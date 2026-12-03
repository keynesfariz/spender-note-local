package domain

import (
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"portspendernote/internal/db"
)

type accountBalanceInfo struct {
	ComputedBalanceMinor   *int64
	NetFlowMinor           int64
	UncountedForeignCount  int64
	FutureTransactionCount int64
	LatestReconciliation   *db.AccountReconciliation
}

const accountMovementsSQL = `
	SELECT account_id, currency, kind,
		CASE WHEN kind = 'income' THEN -amount_minor ELSE amount_minor END AS signed_outflow_minor,
		COALESCE(source_posted_at_utc, occurred_at_utc) AS posted_at_utc
	FROM transactions
	WHERE account_id IS NOT NULL
	UNION ALL
	SELECT destination_account_id, destination_currency, kind, -destination_amount_minor,
		COALESCE(destination_posted_at_utc, occurred_at_utc)
	FROM transactions
	WHERE kind = 'transfer' AND destination_account_id IS NOT NULL`

func resolveAccountTimezone(gdb *gorm.DB, targetTimezone string) (string, error) {
	tz := strings.TrimSpace(targetTimezone)
	if tz == "" {
		var settings db.AppSetting
		err := gdb.Select("timezone").First(&settings, 1).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return "", err
		}
		if err == nil && settings.Timezone != nil {
			tz = strings.TrimSpace(*settings.Timezone)
		}
	}
	if tz == "" {
		tz = "UTC"
	}
	return tz, nil
}

func computeNetFlowAndBalance(accountType string, anchorBalance *int64, netOutflow int64) (int64, *int64) {
	var netFlow int64
	if netOutflow != 0 {
		if accountType == "credit_card" {
			netFlow = netOutflow
		} else {
			netFlow = -netOutflow
		}
	}
	var computed *int64
	if anchorBalance != nil {
		v := *anchorBalance + netFlow
		computed = &v
	}
	return netFlow, computed
}

func computeAccountBalanceAsOf(gdb *gorm.DB, account db.Account, asOfUtc, nowUtc string) (accountBalanceInfo, error) {
	now, err := time.Parse(time.RFC3339, nowUtc)
	if err != nil {
		now = time.Now().UTC()
	}
	summaries, err := projectAccountSummaries(gdb, []db.Account{account}, nil, "UTC", asOfUtc, nowUtc, now)
	if err != nil {
		return accountBalanceInfo{}, err
	}
	s := summaries[0]
	return accountBalanceInfo{
		ComputedBalanceMinor:   s.ComputedBalanceMinor,
		NetFlowMinor:           s.NetFlowMinor,
		UncountedForeignCount:  s.UncountedForeignCount,
		FutureTransactionCount: s.FutureTransactionCount,
		LatestReconciliation:   s.LatestReconciliation,
	}, nil
}

func buildAccountSummaryAt(gdb *gorm.DB, account db.Account, targetTimezone string, identifiers []db.AccountIdentifier, now time.Time) (AccountSummary, error) {
	nowUtc := ToUtcIsoSeconds(now)
	identsByAcct := map[string][]db.AccountIdentifier{account.ID: identifiers}
	summaries, err := projectAccountSummaries(gdb, []db.Account{account}, identsByAcct, targetTimezone, nowUtc, nowUtc, now)
	if err != nil {
		return AccountSummary{}, err
	}
	return summaries[0], nil
}

func buildAccountSummary(gdb *gorm.DB, account db.Account, identifiers []db.AccountIdentifier) (AccountSummary, error) {
	return buildAccountSummaryAt(gdb, account, "", identifiers, time.Now().UTC())
}

func buildAccountSummariesAt(
	gdb *gorm.DB,
	accounts []db.Account,
	identsByAcct map[string][]db.AccountIdentifier,
	targetTimezone string,
	now time.Time,
) ([]AccountSummary, error) {
	nowUtc := ToUtcIsoSeconds(now)
	return projectAccountSummaries(gdb, accounts, identsByAcct, targetTimezone, nowUtc, nowUtc, now)
}

func projectAccountSummaries(
	gdb *gorm.DB,
	accounts []db.Account,
	identsByAcct map[string][]db.AccountIdentifier,
	targetTimezone string,
	asOfUtc string,
	nowUtc string,
	now time.Time,
) ([]AccountSummary, error) {
	if len(accounts) == 0 {
		return []AccountSummary{}, nil
	}

	tz, err := resolveAccountTimezone(gdb, targetTimezone)
	if err != nil {
		return nil, err
	}

	accountIDs := make([]string, len(accounts))
	for i, acct := range accounts {
		accountIDs[i] = acct.ID
	}

	var latestRecRows []db.AccountReconciliation
	if err := gdb.Raw(`
		SELECT id, account_id, currency, computed_balance_minor, actual_balance_minor, adjustment_minor, note, recorded_at_utc
		FROM (
			SELECT *,
				ROW_NUMBER() OVER (PARTITION BY account_id ORDER BY recorded_at_utc DESC, rowid DESC) AS rn
			FROM account_reconciliations
			WHERE account_id IN ? AND recorded_at_utc <= ?
		)
		WHERE rn = 1`, accountIDs, asOfUtc).Scan(&latestRecRows).Error; err != nil {
		return nil, err
	}
	latestRecByAcct := make(map[string]*db.AccountReconciliation, len(latestRecRows))
	for i := range latestRecRows {
		rec := latestRecRows[i]
		latestRecByAcct[rec.AccountID] = &rec
	}

	type acctState struct {
		account         db.Account
		latestRec       *db.AccountReconciliation
		anchorBalance   *int64
		anchorTime      string
		localNetOutflow int64
		foreignCnt      int64
		futureCnt       int64
		hasTx           bool
		hasTypedTx      bool
		cycleBounds     *CreditCardCycleBounds
		curCycleSpent   int64
		curCycleCount   int64
		lastCycleSpent  int64
		lastCycleCount  int64
	}

	states := make([]*acctState, len(accounts))
	stateByID := make(map[string]*acctState, len(accounts))
	for i, acct := range accounts {
		st := &acctState{
			account:   acct,
			latestRec: latestRecByAcct[acct.ID],
		}
		if st.latestRec != nil {
			b := st.latestRec.ActualBalanceMinor
			st.anchorBalance = &b
			st.anchorTime = st.latestRec.RecordedAtUtc
		} else if acct.InitialBalanceMinor != nil && acct.InitialBalanceAsOfUtc <= asOfUtc {
			st.anchorBalance = acct.InitialBalanceMinor
			st.anchorTime = acct.InitialBalanceAsOfUtc
		}
		if acct.Type == "credit_card" && acct.StatementDay != nil {
			if bounds, err := ComputeCreditCardCycleBounds(*acct.StatementDay, tz, now); err == nil {
				st.cycleBounds = &bounds
			}
		}
		states[i] = st
		stateByID[acct.ID] = st
	}

	rows, err := gdb.Raw(`SELECT account_id, currency, kind, signed_outflow_minor, posted_at_utc FROM (`+accountMovementsSQL+`) WHERE account_id IN ?`, accountIDs).Rows()
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	isInAnchorWindow := func(st *acctState, postedAtUtc string) bool {
		if st.anchorBalance == nil {
			return true
		}
		if st.latestRec != nil {
			return postedAtUtc > st.anchorTime
		}
		return postedAtUtc >= st.anchorTime
	}

	for rows.Next() {
		var accountID, currency, kind, postedAtUtc string
		var signedOutflowMinor int64
		if err := rows.Scan(&accountID, &currency, &kind, &signedOutflowMinor, &postedAtUtc); err != nil {
			return nil, err
		}
		st, ok := stateByID[accountID]
		if !ok {
			continue
		}
		st.hasTx = true
		st.hasTypedTx = st.hasTypedTx || kind != "expense"
		if postedAtUtc > nowUtc {
			st.futureCnt++
		}
		if postedAtUtc <= asOfUtc && isInAnchorWindow(st, postedAtUtc) {
			if currency == st.account.Currency {
				st.localNetOutflow += signedOutflowMinor
			} else {
				st.foreignCnt++
			}
		}

		if st.cycleBounds != nil && kind == "expense" && currency == st.account.Currency {
			cb := st.cycleBounds
			if postedAtUtc >= cb.CurrentCycle.StartUtc && postedAtUtc < cb.CurrentCycle.EndExclusiveUtc && postedAtUtc <= nowUtc {
				st.curCycleSpent += signedOutflowMinor
				st.curCycleCount++
			}
			if postedAtUtc >= cb.LastCycle.StartUtc && postedAtUtc < cb.LastCycle.EndExclusiveUtc {
				st.lastCycleSpent += signedOutflowMinor
				st.lastCycleCount++
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	out := make([]AccountSummary, 0, len(accounts))
	for _, st := range states {
		idents := identsByAcct[st.account.ID]
		if idents == nil {
			idents = []db.AccountIdentifier{}
		}

		netFlow, computed := computeNetFlowAndBalance(st.account.Type, st.anchorBalance, st.localNetOutflow)

		var billingCycle *CreditCardBillingCycleSummary
		if st.cycleBounds != nil && st.account.StatementDay != nil {
			billingCycle = &CreditCardBillingCycleSummary{
				StatementDay:      *st.account.StatementDay,
				LastStatementDate: st.cycleBounds.LastStatementDate,
				CurrentCycle: BillingCycleSpendSummary{
					StartDate:        st.cycleBounds.CurrentCycle.StartDate,
					EndDate:          st.cycleBounds.CurrentCycle.EndDate,
					SpentMinor:       st.curCycleSpent,
					TransactionCount: st.curCycleCount,
				},
				LastCycle: BillingCycleSpendSummary{
					StartDate:        st.cycleBounds.LastCycle.StartDate,
					EndDate:          st.cycleBounds.LastCycle.EndDate,
					SpentMinor:       st.lastCycleSpent,
					TransactionCount: st.lastCycleCount,
				},
			}
		}

		typeLocked := st.latestRec != nil || st.hasTypedTx || (st.account.Status != "provisional" && st.hasTx)

		out = append(out, AccountSummary{
			Account:                st.account,
			Identifiers:            idents,
			ComputedBalanceMinor:   computed,
			NetFlowMinor:           netFlow,
			UncountedForeignCount:  st.foreignCnt,
			FutureTransactionCount: st.futureCnt,
			LatestReconciliation:   st.latestRec,
			BillingCycle:           billingCycle,
			TypeLocked:             typeLocked,
		})
	}
	return out, nil
}

type ReconcileAccountInput struct {
	AccountID          string  `json:"account_id"`
	ActualBalanceMinor int64   `json:"actual_balance_minor"`
	Note               *string `json:"note"`
	RecordedAtUtc      *string `json:"recorded_at_utc"`
}

func ReconcileAccount(gdb *gorm.DB, input ReconcileAccountInput) (map[string]any, error) {
	return reconcileAccountAt(gdb, input, time.Now().UTC())
}

func reconcileAccountAt(gdb *gorm.DB, input ReconcileAccountInput, now time.Time) (map[string]any, error) {
	nowUtc := ToUtcIsoSeconds(now)
	recordedAt := nowUtc
	if input.RecordedAtUtc != nil && strings.TrimSpace(*input.RecordedAtUtc) != "" {
		recordedAt = strings.TrimSpace(*input.RecordedAtUtc)
	}
	if !IsValidUtcIsoSeconds(recordedAt) {
		return nil, errors.New("Reconciliation timestamp must be a valid UTC ISO-8601 string.")
	}
	if recordedAt > nowUtc {
		return nil, errors.New("Reconciliation timestamp cannot be in the future.")
	}

	var rec db.AccountReconciliation
	var summary AccountSummary
	err := gdb.Transaction(func(tx *gorm.DB) error {
		var current db.Account
		if err := tx.Where("id = ?", input.AccountID).First(&current).Error; err != nil {
			return errors.New("Account not found.")
		}

		balBefore, err := computeAccountBalanceAsOf(tx, current, recordedAt, nowUtc)
		if err != nil {
			return err
		}
		computedMinor := input.ActualBalanceMinor
		if balBefore.ComputedBalanceMinor != nil {
			computedMinor = *balBefore.ComputedBalanceMinor
		}
		adjMinor := input.ActualBalanceMinor - computedMinor

		var note *string
		if input.Note != nil && strings.TrimSpace(*input.Note) != "" {
			n := strings.TrimSpace(*input.Note)
			note = &n
		}

		rec = db.AccountReconciliation{
			ID:                   uuid.NewString(),
			AccountID:            input.AccountID,
			Currency:             current.Currency,
			ComputedBalanceMinor: computedMinor,
			ActualBalanceMinor:   input.ActualBalanceMinor,
			AdjustmentMinor:      adjMinor,
			Note:                 note,
			RecordedAtUtc:        recordedAt,
		}
		if err := tx.Create(&rec).Error; err != nil {
			return err
		}

		if current.Status != "confirmed" {
			if err := tx.Model(&db.Account{}).Where("id = ?", input.AccountID).Update("status", "confirmed").Error; err != nil {
				return err
			}
			current.Status = "confirmed"
		}

		built, err := buildAccountSummaryAt(tx, current, "", nil, now)
		if err != nil {
			return err
		}
		summary = built
		summary.TypeLocked = true
		return nil
	})
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"reconciliation": rec,
		"account":        summary,
	}, nil
}

func ListAccountReconciliations(gdb *gorm.DB, accountID string) ([]db.AccountReconciliation, error) {
	rows := []db.AccountReconciliation{}
	if err := gdb.Where("account_id = ?", accountID).Order("recorded_at_utc DESC, rowid DESC").Find(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}
