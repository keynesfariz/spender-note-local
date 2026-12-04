package domain

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"strings"

	"github.com/glebarez/go-sqlite"
	"gorm.io/gorm"

	"portspendernote/internal/db"
	"portspendernote/internal/llm"
)

// SQLite's built-in lower() folds ASCII only. Use the domain's sender
// normalization and Go's Unicode case folding for the existing search rules.
func init() {
	sqlite.MustRegisterDeterministicScalarFunction("spender_normalized_sender", 1,
		func(_ *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
			return NormalizeSenderEmail(args[0].(string)), nil
		})
	sqlite.MustRegisterDeterministicScalarFunction("spender_unicode_lower", 1,
		func(_ *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
			return strings.ToLower(args[0].(string)), nil
		})
}

const ignoredEmailBase = `
	FROM raw_emails re
	JOIN email_extractions ee ON ee.email_id = re.id
	WHERE re.status = '` + string(RawEmailStatusNonTransaction) + `'
	  AND ee.triage_state = '` + string(TriageStateIgnored) + `'`

func ListIgnoredEmails(gdb *gorm.DB, params ListIgnoredEmailsParams) (*PaginatedIgnoredEmailsResponse, error) {
	pageSize := params.PageSize
	if pageSize <= 0 {
		pageSize = 25
	}

	result := PaginatedIgnoredEmailsResponse{
		Items:            []IgnoredEmailItem{},
		Page:             max(1, params.Page),
		PageSize:         min(100, pageSize),
		AvailableSenders: []string{},
	}
	base := ignoredEmailBase
	var args []any
	if sender := NormalizeSenderEmail(params.SenderEmail); sender != "" {
		base += " AND spender_normalized_sender(re.from_address) = ?"
		args = append(args, sender)
	}
	if search := strings.ToLower(strings.TrimSpace(params.Search)); search != "" {
		base += ` AND instr(spender_unicode_lower(
			re.subject || char(10) || re.from_address || char(10) ||
			TRIM(COALESCE(ee.merchant_raw, '')) || char(10) ||
			COALESCE(ee.triage_subject_pattern, '') || char(10) ||
			COALESCE(ee.triage_body_cue, '')), ?) > 0`
		args = append(args, search)
	}

	err := gdb.Transaction(func(tx *gorm.DB) error {
		var senders []string
		if err := tx.Raw(`
			SELECT DISTINCT spender_normalized_sender(from_address) AS email
			FROM (SELECT DISTINCT re.from_address` + ignoredEmailBase + `)
			ORDER BY email`).Scan(&senders).Error; err != nil {
			return err
		}
		for _, sender := range senders {
			if sender != "" {
				result.AvailableSenders = append(result.AvailableSenders, sender)
			}
		}

		if err := tx.Raw("SELECT COUNT(*) "+base, args...).Scan(&result.TotalCount).Error; err != nil {
			return err
		}
		if result.TotalCount == 0 || int64(result.Page-1) > (result.TotalCount-1)/int64(result.PageSize) {
			return nil
		}

		offset := int64(result.Page-1) * int64(result.PageSize)
		if err := tx.Raw(`
			SELECT re.id AS email_id, re.from_address,
				spender_normalized_sender(re.from_address) AS sender_email,
				re.subject, re.received_at_utc, ee.amount_minor, ee.currency, ee.occurred_at_utc,
				NULLIF(TRIM(COALESCE(ee.merchant_raw, '')), '') AS merchant_raw,
				ee.category, ee.extraction_model,
				COALESCE(ee.triage_signature_key, '') AS triage_signature_key,
				COALESCE(ee.triage_subject_pattern, '') AS triage_subject_pattern,
				COALESCE(ee.triage_body_cue, '') AS triage_body_cue,
				ee.extraction_model = '`+ExtractionModelPolicyIgnore+`' AS pre_llm_skipped
			`+base+`
			ORDER BY COALESCE(ee.occurred_at_utc, re.received_at_utc) DESC, re.internal_date_ms DESC, re.id DESC
			LIMIT ? OFFSET ?`, append(args, result.PageSize, offset)...).Scan(&result.Items).Error; err != nil {
			return err
		}
		if params.SummaryOnly || len(result.Items) == 0 {
			return nil
		}

		emailIDs := make([]string, len(result.Items))
		for i, item := range result.Items {
			emailIDs[i] = item.EmailID
		}
		var bodies []struct {
			ID          string
			CleanedText string
		}
		if err := tx.Raw("SELECT id, cleaned_text FROM raw_emails WHERE id IN ?", emailIDs).Scan(&bodies).Error; err != nil {
			return err
		}
		byEmailID := make(map[string]*string, len(bodies))
		for i := range bodies {
			byEmailID[bodies[i].ID] = &bodies[i].CleanedText
		}
		for i := range result.Items {
			result.Items[i].CleanedText = byEmailID[result.Items[i].EmailID]
		}
		return nil
	}, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, err
	}
	return &result, nil
}

func GetIgnoredEmailBody(gdb *gorm.DB, emailID string) (string, error) {
	var body string
	err := gdb.Raw("SELECT re.cleaned_text "+ignoredEmailBase+" AND re.id = ?", emailID).Row().Scan(&body)
	if errors.Is(err, sql.ErrNoRows) {
		return "", &NotFoundError{Message: "Ignored email not found."}
	}
	return body, err
}

func PromoteIgnoredEmail(gdb *gorm.DB, ctx context.Context, emailID string, adapter LLMAdapter) (*PromoteIgnoredEmailResult, error) {
	emailID = strings.TrimSpace(emailID)
	if emailID == "" {
		return nil, &ValidationError{Message: "emailId is required."}
	}

	target, err := loadTriageCandidateInTx(gdb, emailID)
	if err != nil {
		return nil, err
	}
	if target.RawStatus != string(RawEmailStatusNonTransaction) || target.TriageState == nil || *target.TriageState != string(TriageStateIgnored) {
		return nil, &ConflictError{Message: "Email is no longer in the ignored state."}
	}

	hasCompleteDraft := target.ExtractionModel != ExtractionModelPolicyIgnore &&
		target.AmountMinor != nil &&
		target.Currency != nil &&
		IsValidAdmissionDraft(*target.AmountMinor, *target.Currency)

	var extracted *llm.ExtractResult
	usedLlm := false
	llmModelName := target.ExtractionModel

	if !hasCompleteDraft {
		rt, err := LoadLLMRuntime(gdb, "Select a model from your local LLM server in Settings before recovering skipped emails.", adapter)
		if err != nil {
			return nil, err
		}
		llmModelName = rt.Model

		prompt, err := LoadExtractionInput(gdb, rt.CountryCode, rt.Currency, rt.Timezone)
		if err != nil {
			return nil, err
		}
		input := ExtractionInputForEmail(gdb, prompt, ExtractionEmail{
			EmailID: target.EmailID, FromAddress: target.FromAddress, Subject: target.Subject,
			CleanedText: target.CleanedText, ReceivedAtUtc: target.ReceivedAtUtc, SenderID: target.SenderID,
		})
		extracted, err = rt.ExtractTransaction(ctx, input)
		if err != nil {
			return nil, err
		}
		usedLlm = true
		if !IsValidAdmissionDraft(extracted.AmountMinor, extracted.Currency) {
			return nil, &UnprocessableError{Message: "Local LLM could not extract a positive monetary amount from this email."}
		}
	}

	var txID string
	err = db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		curRow, err := loadTriageCandidateInTx(tx, emailID)
		if err != nil {
			var nf *NotFoundError
			if errors.As(err, &nf) {
				return &ConflictError{Message: "Email was already promoted or changed."}
			}
			return err
		}
		if curRow.RawStatus != string(RawEmailStatusNonTransaction) || curRow.TriageState == nil || *curRow.TriageState != string(TriageStateIgnored) {
			return &ConflictError{Message: "Email was already promoted or changed."}
		}
		nowUtc := NowUtcIsoSeconds()

		var admitted AdmissionResult
		var saveErr error
		if usedLlm {
			admitted, saveErr = PromoteExtractedEmail(tx, curRow.toAdmissionEmail(), *extracted, llmModelName, nowUtc)
		} else {
			admitted, saveErr = PromoteStoredDraft(tx, curRow.toStoredAdmissionDraft(), nowUtc)
		}
		if saveErr != nil {
			return saveErr
		}
		txID = admitted.TransactionID
		return nil
	})
	if err != nil {
		return nil, err
	}

	updated, err := getTransactionItem(gdb, txID, nil)
	if err != nil {
		return nil, err
	}
	return &PromoteIgnoredEmailResult{
		Transaction: *updated,
		EmailID:     emailID,
		UsedLlm:     usedLlm,
	}, nil
}
