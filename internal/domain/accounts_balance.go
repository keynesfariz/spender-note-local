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

const (
	anchorUnrestricted = iota
	anchorAfterReconciliation
	anchorAtOrAfterInitialBalance
)

const sourceMovementsSQL = `
	SELECT account_id, currency, kind,
		CASE WHEN kind = 'income' THEN -amount_minor ELSE amount_minor END AS signed_outflow_minor,
		COALESCE(source_posted_at_utc, occurred_at_utc) AS posted_at_utc
	FROM transactions`

const destinationMovementsSQL = `
	SELECT destination_account_id, destination_currency, kind, -destination_amount_minor,
		COALESCE(destination_posted_at_utc, occurred_at_utc)
	FROM transactions`

const accountMovementsSQL = sourceMovementsSQL + `
	WHERE account_id IS NOT NULL
	UNION ALL` + destinationMovementsSQL + `
	WHERE kind = 'transfer' AND destination_account_id IS NOT NULL`

// movementAggregateQuery groups one account's movements into the balance
// aggregates projectAccountSummaries needs. Placeholders are numbered so each
// value binds once: ?1 asOfUtc, ?2 anchorMode, ?3 anchorTime, ?4 account
// currency, ?5 nowUtc, ?6 hasCycle, ?7 current-cycle start, ?8 current-cycle
// end (exclusive), ?9 last-cycle start, ?10 last-cycle end (exclusive),
// ?11 account ID (both UNION arms).
func movementAggregateQuery() string {
	arm := func(signed, posted, currency string) string {
		inAnchor := "(?2 = 0 OR (?2 = 1 AND " + posted + " > ?3) OR (?2 = 2 AND " + posted + " >= ?3))"
		inCycleCur := "(?6 = 1 AND kind = 'expense' AND " + currency + " = ?4 AND " + posted + " >= ?7 AND " + posted + " < ?8 AND " + posted + " <= ?5)"
		inCycleLast := "(?6 = 1 AND kind = 'expense' AND " + currency + " = ?4 AND " + posted + " >= ?9 AND " + posted + " < ?10)"
		return `
			SELECT
				COALESCE(SUM(CASE WHEN ` + posted + ` <= ?1 AND ` + inAnchor + ` AND ` + currency + ` = ?4 THEN ` + signed + ` ELSE 0 END), 0) AS local_outflow,
				COALESCE(SUM(CASE WHEN ` + posted + ` <= ?1 AND ` + inAnchor + ` AND ` + currency + ` <> ?4 THEN 1 ELSE 0 END), 0) AS foreign_count,
				COALESCE(SUM(CASE WHEN ` + posted + ` > ?5 THEN 1 ELSE 0 END), 0) AS future_count,
				COALESCE(SUM(CASE WHEN kind <> 'expense' THEN 1 ELSE 0 END), 0) AS typed_count,
				COUNT(*) AS movement_count,
				COALESCE(SUM(CASE WHEN ` + inCycleCur + ` THEN ` + signed + ` ELSE 0 END), 0) AS cur_spent,
				COALESCE(SUM(CASE WHEN ` + inCycleCur + ` THEN 1 ELSE 0 END), 0) AS cur_count,
				COALESCE(SUM(CASE WHEN ` + inCycleLast + ` THEN ` + signed + ` ELSE 0 END), 0) AS last_spent,
				COALESCE(SUM(CASE WHEN ` + inCycleLast + ` THEN 1 ELSE 0 END), 0) AS last_count
			FROM transactions`
	}
	sourceArm := arm("CASE WHEN kind = 'income' THEN -amount_minor ELSE amount_minor END", "COALESCE(source_posted_at_utc, occurred_at_utc)", "currency")
	destinationArm := arm("-destination_amount_minor", "COALESCE(destination_posted_at_utc, occurred_at_utc)", "destination_currency")
	return `
		SELECT
			COALESCE(SUM(local_outflow), 0) AS local_outflow,
			COALESCE(SUM(foreign_count), 0) AS foreign_count,
			COALESCE(SUM(future_count), 0) AS future_count,
			COALESCE(SUM(typed_count), 0) AS typed_count,
			COALESCE(SUM(movement_count), 0) AS movement_count,
			COALESCE(SUM(cur_spent), 0) AS cur_spent,
			COALESCE(SUM(cur_count), 0) AS cur_count,
			COALESCE(SUM(last_spent), 0) AS last_spent,
			COALESCE(SUM(last_count), 0) AS last_count
		FROM (` + sourceArm + `
			WHERE account_id = ?11
			UNION ALL` + destinationArm + `
			WHERE kind = 'transfer' AND destination_account_id = ?11
		)`
}

// movementAggregateQueryNoCycle is the lean variant of
// movementAggregateQuery for accounts without cycle bounds: it returns
// only the 5 non-cycle aggregates, dropping the 4 cycle CASE sums.
// Placeholder numbering matches movementAggregateQuery (?1..?5 and ?11;
// ?6..?10 are unused), so movementAggregateArgs can be reused as-is.
func movementAggregateQueryNoCycle() string {
	arm := func(signed, posted, currency string) string {
		inAnchor := "(?2 = 0 OR (?2 = 1 AND " + posted + " > ?3) OR (?2 = 2 AND " + posted + " >= ?3))"
		return `
			SELECT
				COALESCE(SUM(CASE WHEN ` + posted + ` <= ?1 AND ` + inAnchor + ` AND ` + currency + ` = ?4 THEN ` + signed + ` ELSE 0 END), 0) AS local_outflow,
				COALESCE(SUM(CASE WHEN ` + posted + ` <= ?1 AND ` + inAnchor + ` AND ` + currency + ` <> ?4 THEN 1 ELSE 0 END), 0) AS foreign_count,
				COALESCE(SUM(CASE WHEN ` + posted + ` > ?5 THEN 1 ELSE 0 END), 0) AS future_count,
				COALESCE(SUM(CASE WHEN kind <> 'expense' THEN 1 ELSE 0 END), 0) AS typed_count,
				COUNT(*) AS movement_count
			FROM transactions`
	}
	sourceArm := arm("CASE WHEN kind = 'income' THEN -amount_minor ELSE amount_minor END", "COALESCE(source_posted_at_utc, occurred_at_utc)", "currency")
	destinationArm := arm("-destination_amount_minor", "COALESCE(destination_posted_at_utc, occurred_at_utc)", "destination_currency")
	return `
		SELECT
			COALESCE(SUM(local_outflow), 0) AS local_outflow,
			COALESCE(SUM(foreign_count), 0) AS foreign_count,
			COALESCE(SUM(future_count), 0) AS future_count,
			COALESCE(SUM(typed_count), 0) AS typed_count,
			COALESCE(SUM(movement_count), 0) AS movement_count
		FROM (` + sourceArm + `
			WHERE account_id = ?11
			UNION ALL` + destinationArm + `
			WHERE kind = 'transfer' AND destination_account_id = ?11
		)`
}

func movementAggregateArgs(accountID, accountCurrency, asOfUtc, nowUtc string, anchorMode int, anchorTime string, hasCycle int, curStart, curEnd, lastStart, lastEnd string) []any {
	return []any{asOfUtc, anchorMode, anchorTime, accountCurrency, nowUtc, hasCycle, curStart, curEnd, lastStart, lastEnd, accountID}
}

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

	// One indexed LIMIT 1 lookup per account instead of a window scan over
	// every reconciliation row for every account.
	latestRecByAcct := make(map[string]*db.AccountReconciliation, len(accountIDs))
	for _, accountID := range accountIDs {
		var recRows []db.AccountReconciliation
		if err := gdb.Raw(`
			SELECT id, account_id, currency, computed_balance_minor, actual_balance_minor, adjustment_minor, note, recorded_at_utc
			FROM account_reconciliations
			WHERE account_id = ? AND recorded_at_utc <= ?
			ORDER BY recorded_at_utc DESC, rowid DESC
			LIMIT 1`, accountID, asOfUtc).Scan(&recRows).Error; err != nil {
			return nil, err
		}
		if len(recRows) > 0 {
			rec := recRows[0]
			latestRecByAcct[accountID] = &rec
		}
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
	}

	// Aggregate movements in SQL, one grouped query per account, instead of
	// streaming every movement row into Go. Each query applies that account's
	// anchor window and credit-card cycle bounds as scalar parameters.
	query := movementAggregateQuery()
	queryNoCycle := movementAggregateQueryNoCycle()
	for _, st := range states {
		anchorMode := anchorUnrestricted
		anchorTime := ""
		if st.anchorBalance != nil {
			anchorTime = st.anchorTime
			if st.latestRec != nil {
				anchorMode = anchorAfterReconciliation
			} else {
				anchorMode = anchorAtOrAfterInitialBalance
			}
		}
		hasCycle := 0
		curStart, curEnd, lastStart, lastEnd := "", "", "", ""
		if st.cycleBounds != nil {
			hasCycle = 1
			curStart = st.cycleBounds.CurrentCycle.StartUtc
			curEnd = st.cycleBounds.CurrentCycle.EndExclusiveUtc
			lastStart = st.cycleBounds.LastCycle.StartUtc
			lastEnd = st.cycleBounds.LastCycle.EndExclusiveUtc
		}
		args := movementAggregateArgs(st.account.ID, st.account.Currency, asOfUtc, nowUtc, anchorMode, anchorTime, hasCycle, curStart, curEnd, lastStart, lastEnd)
		if st.cycleBounds == nil {
			var agg struct {
				LocalOutflow  int64 `gorm:"column:local_outflow"`
				ForeignCount  int64 `gorm:"column:foreign_count"`
				FutureCount   int64 `gorm:"column:future_count"`
				TypedCount    int64 `gorm:"column:typed_count"`
				MovementCount int64 `gorm:"column:movement_count"`
			}
			if err := gdb.Raw(queryNoCycle, args...).Scan(&agg).Error; err != nil {
				return nil, err
			}
			st.localNetOutflow = agg.LocalOutflow
			st.foreignCnt = agg.ForeignCount
			st.futureCnt = agg.FutureCount
			st.hasTx = agg.MovementCount > 0
			st.hasTypedTx = agg.TypedCount > 0
			// Cycle fields stay 0: no cycle bounds for this account.
			continue
		}
		var agg struct {
			LocalOutflow  int64 `gorm:"column:local_outflow"`
			ForeignCount  int64 `gorm:"column:foreign_count"`
			FutureCount   int64 `gorm:"column:future_count"`
			TypedCount    int64 `gorm:"column:typed_count"`
			MovementCount int64 `gorm:"column:movement_count"`
			CurSpent      int64 `gorm:"column:cur_spent"`
			CurCount      int64 `gorm:"column:cur_count"`
			LastSpent     int64 `gorm:"column:last_spent"`
			LastCount     int64 `gorm:"column:last_count"`
		}
		if err := gdb.Raw(query, args...).Scan(&agg).Error; err != nil {
			return nil, err
		}
		st.localNetOutflow = agg.LocalOutflow
		st.foreignCnt = agg.ForeignCount
		st.futureCnt = agg.FutureCount
		st.hasTx = agg.MovementCount > 0
		st.hasTypedTx = agg.TypedCount > 0
		st.curCycleSpent = agg.CurSpent
		st.curCycleCount = agg.CurCount
		st.lastCycleSpent = agg.LastSpent
		st.lastCycleCount = agg.LastCount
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
