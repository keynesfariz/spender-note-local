package domain

import "strings"

// TriageAction is the user-facing verdict action submitted when triaging a skipped draft.
type TriageAction string

const (
	TriageActionPromote TriageAction = "promote"
	TriageActionIgnore  TriageAction = "ignore"
)

// TriagePolicyAction is the persisted action stored in sender_triage_policies.action.
type TriagePolicyAction string

const (
	TriagePolicyActionAdmit  TriagePolicyAction = "admit"
	TriagePolicyActionIgnore TriagePolicyAction = "ignore"
)

// TriageState is the persisted triage_state value stored in email_extractions.triage_state.
type TriageState string

const (
	// TriageStateSkippedDraft represents an unjudged skipped draft awaiting user triage.
	// Persisted in SQLite as the legacy "ghost" string value for backward compatibility.
	TriageStateSkippedDraft TriageState = "ghost"
	TriageStateIgnored      TriageState = "ignored"
	TriageStatePromoted     TriageState = "promoted"
)

// RawEmailStatus is the persisted status value stored in raw_emails.status.
type RawEmailStatus string

const (
	RawEmailStatusExtracted      RawEmailStatus = "extracted"
	RawEmailStatusNonTransaction RawEmailStatus = "non_transaction"
)

type GhostRowItem struct {
	EmailID              string  `json:"email_id"`
	FromAddress          string  `json:"from_address"`
	SenderEmail          string  `json:"sender_email"`
	Subject              string  `json:"subject"`
	AmountMinor          int64   `json:"amount_minor"`
	Currency             string  `json:"currency"`
	OccurredAtUtc        string  `json:"occurred_at_utc"`
	MerchantRaw          *string `json:"merchant_raw"`
	Category             *string `json:"category"`
	AccountID            *string `json:"account_id"`
	AccountName          *string `json:"account_name"`
	PaymentMethodRaw     *string `json:"payment_method_raw"`
	TriageSignatureKey   string  `json:"triage_signature_key"`
	TriageSubjectPattern string  `json:"triage_subject_pattern"`
	TriageBodyCue        string  `json:"triage_body_cue"`
	IsForeignCurrency    bool    `json:"isForeignCurrency"`
}

type PaginatedSkippedTransactionsResponse struct {
	Items      []GhostRowItem `json:"items"`
	TotalCount int64          `json:"totalCount"`
	Page       int            `json:"page"`
	PageSize   int            `json:"pageSize"`
}

type TriagePriorPolicyState struct {
	Existed bool   `json:"existed"`
	Action  string `json:"action"`
}

type TriageUndoPayload struct {
	Action                       string                 `json:"action"`
	SenderEmail                  string                 `json:"sender_email"`
	SignatureKey                 string                 `json:"signature_key"`
	SubjectPattern               string                 `json:"subject_pattern"`
	BodyCue                      string                 `json:"body_cue"`
	PriorPolicy                  TriagePriorPolicyState `json:"prior_policy"`
	AffectedEmailIDs             []string               `json:"affected_email_ids"`
	CreatedTransactionIDs        []string               `json:"created_transaction_ids"`
	CreatedProvisionalAccountIDs []string               `json:"created_provisional_account_ids"`
}

type ApplyTriageVerdictInput struct {
	EmailID   string `json:"emailId"`
	Action    string `json:"action"`
	StartDate string `json:"startDate,omitempty"`
	EndDate   string `json:"endDate,omitempty"`
}

type SenderTriagePolicyView struct {
	ID                 string `json:"id"`
	SenderEmail        string `json:"sender_email"`
	SignatureKey       string `json:"signature_key"`
	SubjectPattern     string `json:"subject_pattern"`
	BodyCue            string `json:"body_cue"`
	Action             string `json:"action"`
	IgnoredCount       int64  `json:"ignored_count"`
	GhostCount         int64  `json:"ghost_count"`
	RestoredGhostCount int64  `json:"restoredGhostCount,omitempty"`
	CreatedAtUtc       string `json:"created_at_utc"`
	UpdatedAtUtc       string `json:"updated_at_utc"`
}

type TriageVerdictResult struct {
	Policy                SenderTriagePolicyView `json:"policy"`
	AffectedEmailIDs      []string               `json:"affectedEmailIds"`
	CreatedTransactionIDs []string               `json:"createdTransactionIds"`
	AffectedCount         int                    `json:"affectedCount"`
	OutOfRangeCount       int                    `json:"outOfRangeCount"`
	UndoPayload           TriageUndoPayload      `json:"undoPayload"`
}

type TriageUndoInput struct {
	UndoPayload TriageUndoPayload `json:"undoPayload"`
}

type TriageUndoResult struct {
	Ok            bool `json:"ok"`
	RestoredCount int  `json:"restoredCount"`
}

type ListTriagePoliciesParams struct {
	SenderEmail string
	Search      string
}

type UpdateTriagePolicyInput struct {
	Action string `json:"action"`
}

type DeleteTriagePolicyResult struct {
	Ok                 bool  `json:"ok"`
	RestoredGhostCount int64 `json:"restoredGhostCount"`
}

type IgnoredEmailItem struct {
	EmailID              string  `json:"email_id"`
	FromAddress          string  `json:"from_address"`
	SenderEmail          string  `json:"sender_email"`
	Subject              string  `json:"subject"`
	CleanedText          *string `json:"cleaned_text,omitempty"`
	ReceivedAtUtc        string  `json:"received_at_utc"`
	AmountMinor          *int64  `json:"amount_minor"`
	Currency             *string `json:"currency"`
	OccurredAtUtc        *string `json:"occurred_at_utc"`
	MerchantRaw          *string `json:"merchant_raw"`
	Category             *string `json:"category"`
	ExtractionModel      string  `json:"extraction_model"`
	TriageSignatureKey   string  `json:"triage_signature_key"`
	TriageSubjectPattern string  `json:"triage_subject_pattern"`
	TriageBodyCue        string  `json:"triage_body_cue"`
	PreLlmSkipped        bool    `json:"preLlmSkipped"`
}

type ListIgnoredEmailsParams struct {
	SenderEmail string
	Search      string
	Page        int
	PageSize    int
	SummaryOnly bool
}

type PaginatedIgnoredEmailsResponse struct {
	Items            []IgnoredEmailItem `json:"items"`
	TotalCount       int64              `json:"totalCount"`
	Page             int                `json:"page"`
	PageSize         int                `json:"pageSize"`
	AvailableSenders []string           `json:"availableSenders"`
}

type PromoteIgnoredEmailResult struct {
	Transaction TransactionListItem `json:"transaction"`
	EmailID     string              `json:"emailId"`
	UsedLlm     bool                `json:"usedLlm"`
}

const triageCandidateColumns = `
	re.id AS email_id, re.sender_id, s.role_hint AS sender_role_hint,
	re.from_address, re.subject, re.cleaned_text, re.received_at_utc,
	re.status AS raw_status, ee.email_kind, ee.amount_minor, ee.currency,
	ee.occurred_at_utc, ee.merchant_raw, ee.category,
	ee.payment_method_raw, ee.bank_account_hint, ee.llm_account_id,
	ee.account_type_guess, ee.reference_code, ee.extraction_model,
	ee.triage_signature_key, ee.triage_subject_pattern, ee.triage_body_cue,
	ee.triage_state`

const validTriageDraftSQL = `(ee.amount_minor IS NOT NULL AND ee.amount_minor > 0
	AND ee.currency IS NOT NULL AND LENGTH(TRIM(ee.currency)) = 3)`

type triageCandidateRow struct {
	EmailID              string  `gorm:"column:email_id"`
	SenderID             *string `gorm:"column:sender_id"`
	SenderRoleHint       *string `gorm:"column:sender_role_hint"`
	FromAddress          string  `gorm:"column:from_address"`
	Subject              string  `gorm:"column:subject"`
	CleanedText          string  `gorm:"column:cleaned_text"`
	ReceivedAtUtc        string  `gorm:"column:received_at_utc"`
	RawStatus            string  `gorm:"column:raw_status"`
	EmailKind            string  `gorm:"column:email_kind"`
	AmountMinor          *int64  `gorm:"column:amount_minor"`
	Currency             *string `gorm:"column:currency"`
	OccurredAtUtc        *string `gorm:"column:occurred_at_utc"`
	MerchantRaw          *string `gorm:"column:merchant_raw"`
	Category             *string `gorm:"column:category"`
	PaymentMethodRaw     *string `gorm:"column:payment_method_raw"`
	BankAccountHint      *string `gorm:"column:bank_account_hint"`
	LlmAccountID         *string `gorm:"column:llm_account_id"`
	AccountTypeGuess     *string `gorm:"column:account_type_guess"`
	ReferenceCode        *string `gorm:"column:reference_code"`
	ExtractionModel      string  `gorm:"column:extraction_model"`
	TriageSignatureKey   *string `gorm:"column:triage_signature_key"`
	TriageSubjectPattern *string `gorm:"column:triage_subject_pattern"`
	TriageBodyCue        *string `gorm:"column:triage_body_cue"`
	TriageState          *string `gorm:"column:triage_state"`
}

func (r triageCandidateRow) toAdmissionEmail() AdmissionEmail {
	return AdmissionEmail{
		ID:            r.EmailID,
		SenderID:      r.SenderID,
		RoleHint:      r.SenderRoleHint,
		FromAddress:   r.FromAddress,
		Subject:       r.Subject,
		CleanedText:   r.CleanedText,
		ReceivedAtUtc: r.ReceivedAtUtc,
	}
}

func (r triageCandidateRow) toStoredAdmissionDraft() StoredAdmissionDraft {
	return StoredAdmissionDraft{
		Email:            r.toAdmissionEmail(),
		EmailKind:        r.EmailKind,
		AmountMinor:      r.AmountMinor,
		Currency:         r.Currency,
		OccurredAtUtc:    r.OccurredAtUtc,
		MerchantRaw:      r.MerchantRaw,
		Category:         r.Category,
		PaymentMethodRaw: r.PaymentMethodRaw,
		BankAccountHint:  r.BankAccountHint,
		LlmAccountID:     r.LlmAccountID,
		AccountTypeGuess: r.AccountTypeGuess,
		ReferenceCode:    r.ReferenceCode,
	}
}

func strPtrOrNil(s string) *string {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func isWithinRangeUtc(tsUtc, startUtc, endUtc string) bool {
	if startUtc == "" || endUtc == "" {
		return true
	}
	return tsUtc >= startUtc && tsUtc < endUtc
}
