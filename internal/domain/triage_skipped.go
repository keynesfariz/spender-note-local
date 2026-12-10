package domain

import "gorm.io/gorm"

const maxSkippedDraftRowsPerPage = 100

const eligibleSkippedDraftBase = `
		FROM raw_emails re
		JOIN email_extractions ee ON ee.email_id = re.id
		WHERE re.status = '` + string(RawEmailStatusNonTransaction) + `'
		  AND ee.triage_state = '` + string(TriageStateSkippedDraft) + `'
		  AND ` + nonStatementExtractionSQL + `
		  AND ` + validTriageDraftSQL

type rawSkippedDraftRow struct {
	EmailID              string  `gorm:"column:email_id"`
	SenderID             *string `gorm:"column:sender_id"`
	FromAddress          string  `gorm:"column:from_address"`
	Subject              string  `gorm:"column:subject"`
	AmountMinor          int64   `gorm:"column:amount_minor"`
	Currency             string  `gorm:"column:currency"`
	OccurredAtUtc        string  `gorm:"column:effective_occurred_at_utc"`
	MerchantRaw          *string `gorm:"column:merchant_raw"`
	Category             *string `gorm:"column:category"`
	PaymentMethodRaw     *string `gorm:"column:payment_method_raw"`
	LlmAccountID         *string `gorm:"column:llm_account_id"`
	TriageSignatureKey   string  `gorm:"column:triage_signature_key"`
	TriageSubjectPattern string  `gorm:"column:triage_subject_pattern"`
	TriageBodyCue        string  `gorm:"column:triage_body_cue"`
}

func readSkippedDraftRows(gdb *gorm.DB, limit, offset int) ([]rawSkippedDraftRow, error) {
	var rawRows []rawSkippedDraftRow
	if err := gdb.Raw(`
		SELECT
			re.id AS email_id,
			re.sender_id,
			re.from_address,
			re.subject,
			ee.amount_minor,
			UPPER(TRIM(ee.currency)) AS currency,
			COALESCE(ee.occurred_at_utc, re.received_at_utc) AS effective_occurred_at_utc,
			NULLIF(TRIM(COALESCE(ee.merchant_raw, '')), '') AS merchant_raw,
			ee.category,

			ee.payment_method_raw,
			ee.llm_account_id,
			COALESCE(ee.triage_signature_key, '') AS triage_signature_key,
			COALESCE(ee.triage_subject_pattern, '') AS triage_subject_pattern,
			COALESCE(ee.triage_body_cue, '') AS triage_body_cue
		`+eligibleSkippedDraftBase+`
		ORDER BY effective_occurred_at_utc DESC, re.internal_date_ms DESC, re.id DESC LIMIT ? OFFSET ?`,
		limit, offset,
	).Scan(&rawRows).Error; err != nil {
		return nil, err
	}

	return rawRows, nil
}

func mapSkippedDraftRows(gdb *gorm.DB, rawRows []rawSkippedDraftRow, appCurrency string) ([]GhostRowItem, error) {
	if len(rawRows) == 0 {
		return []GhostRowItem{}, nil
	}

	type acctNameRow struct {
		ID   string `gorm:"column:id"`
		Name string `gorm:"column:name"`
	}
	var acctRows []acctNameRow
	if err := gdb.Raw(`SELECT id, name FROM accounts`).Scan(&acctRows).Error; err != nil {
		return nil, err
	}
	acctNameByID := make(map[string]string, len(acctRows))
	for _, a := range acctRows {
		acctNameByID[a.ID] = a.Name
	}

	// Batch the sender-default lookups that MatchAccountForExtraction would
	// otherwise run once per row.
	senderDefaultByID := make(map[string]string)
	{
		seen := make(map[string]bool)
		var senderIDs []string
		for _, r := range rawRows {
			if r.SenderID != nil && *r.SenderID != "" && !seen[*r.SenderID] {
				seen[*r.SenderID] = true
				senderIDs = append(senderIDs, *r.SenderID)
			}
		}
		if len(senderIDs) > 0 {
			var senderRows []struct {
				ID               string  `gorm:"column:id"`
				DefaultAccountID *string `gorm:"column:default_account_id"`
			}
			if err := gdb.Raw(`SELECT id, default_account_id FROM senders WHERE id IN ?`, senderIDs).Scan(&senderRows).Error; err != nil {
				return nil, err
			}
			for _, s := range senderRows {
				if s.DefaultAccountID != nil && *s.DefaultAccountID != "" {
					if _, ok := acctNameByID[*s.DefaultAccountID]; ok {
						senderDefaultByID[s.ID] = *s.DefaultAccountID
					}
				}
			}
		}
	}

	out := make([]GhostRowItem, 0, len(rawRows))
	for _, r := range rawRows {
		var senderDefaultID *string
		if r.SenderID != nil {
			if def, ok := senderDefaultByID[*r.SenderID]; ok {
				senderDefaultID = &def
			}
		}
		resolvedAcctID := resolveExtractionAccountID(senderDefaultID, r.LlmAccountID, func(id string) bool {
			_, ok := acctNameByID[id]
			return ok
		})

		var resolvedAcctName *string
		if resolvedAcctID != nil {
			if name, ok := acctNameByID[*resolvedAcctID]; ok {
				n := name
				resolvedAcctName = &n
			}
		}

		out = append(out, GhostRowItem{
			EmailID:              r.EmailID,
			FromAddress:          r.FromAddress,
			SenderEmail:          NormalizeSenderEmail(r.FromAddress),
			Subject:              r.Subject,
			AmountMinor:          r.AmountMinor,
			Currency:             r.Currency,
			OccurredAtUtc:        r.OccurredAtUtc,
			MerchantRaw:          r.MerchantRaw,
			Category:             r.Category,
			AccountID:            resolvedAcctID,
			AccountName:          resolvedAcctName,
			PaymentMethodRaw:     r.PaymentMethodRaw,
			TriageSignatureKey:   r.TriageSignatureKey,
			TriageSubjectPattern: r.TriageSubjectPattern,
			TriageBodyCue:        r.TriageBodyCue,
			IsForeignCurrency:    appCurrency != "" && r.Currency != appCurrency,
		})
	}

	return out, nil
}

func ListSkippedTransactions(gdb *gorm.DB, page, pageSize int) (*PaginatedSkippedTransactionsResponse, error) {
	page, pageSize = normalizePagination(page, pageSize)

	result := PaginatedSkippedTransactionsResponse{
		Items: []GhostRowItem{}, Page: page, PageSize: pageSize,
	}
	timezone, currency, err := getLocaleConfig(gdb)
	if err != nil {
		return nil, err
	}
	if timezone == nil || *timezone == "" || currency == nil || *currency == "" {
		return &result, nil
	}

	var rows []rawSkippedDraftRow
	err = gdb.Transaction(func(tx *gorm.DB) error {
		if err := tx.Raw(`SELECT COUNT(*) ` + eligibleSkippedDraftBase).Scan(&result.TotalCount).Error; err != nil {
			return err
		}
		if result.TotalCount == 0 || int64(page-1) > (result.TotalCount-1)/int64(pageSize) {
			return nil
		}
		var err error
		rows, err = readSkippedDraftRows(tx, pageSize, (page-1)*pageSize)
		return err
	})
	if err != nil {
		return nil, err
	}
	result.Items, err = mapSkippedDraftRows(gdb, rows, *currency)
	if err != nil {
		return nil, err
	}
	return &result, nil
}
