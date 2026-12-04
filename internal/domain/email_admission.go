package domain

import (
	"regexp"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"portspendernote/internal/db"
	"portspendernote/internal/llm"
)

const (
	ExtractionModelBillingStatement = "rule:billing_statement"
	ExtractionModelUserStatement    = "user:statement"
	ExtractionModelPolicyIgnore     = "policy:ignore"
)

const nonStatementExtractionSQL = `COALESCE(ee.extraction_model, '') NOT IN ('rule:billing_statement', 'user:statement')`

var stmtMultiSpaceRe = regexp.MustCompile(`\s+`)

var universalBillingStatementSubjectPhrases = []string{
	"billing statement",
	"e-statement",
	"estatement",
	"credit card statement",
	"monthly statement",
	"account statement",
}

var universalBillingStatementBodyPrimaryCues = []string{
	"billing statement",
	"e-statement",
	"total billing",
	"statement balance",
	"new balance",
}

var universalBillingStatementBodySecondaryCues = []string{
	"minimum payment",
	"due date",
	"payment due date",
}

func normalizeStatementText(raw string) string {
	return stmtMultiSpaceRe.ReplaceAllString(strings.ToLower(strings.TrimSpace(raw)), " ")
}

func containsAnyPhrase(haystack string, phrases []string) bool {
	for _, phrase := range phrases {
		if strings.Contains(haystack, phrase) {
			return true
		}
	}
	return false
}

// IsBillingStatementEmail detects credit card or bank billing statement summary
// emails so they are skipped as non_transaction instead of being misclassified
// as spending charges. Universal English phrases always apply; local phrases
// from the active country pack are layered on top when countryCode matches a
// discovered country file.
func IsBillingStatementEmail(subject, cleanedText string, countryCode *string) bool {
	var localFilter *BillingStatementFilter
	if countryCode != nil && strings.TrimSpace(*countryCode) != "" {
		if pack := FindCountryPackByCode(*countryCode); pack != nil {
			localFilter = &pack.BillingStatementFilter
		}
	}

	normSubject := normalizeStatementText(subject)
	if normSubject != "" {
		if containsAnyPhrase(normSubject, universalBillingStatementSubjectPhrases) {
			return true
		}
		if localFilter != nil && containsAnyPhrase(normSubject, localFilter.SubjectPhrases) {
			return true
		}
	}

	normBody := normalizeStatementText(cleanedText)
	if normBody == "" {
		return false
	}

	hasPrimary := containsAnyPhrase(normBody, universalBillingStatementBodyPrimaryCues) ||
		(localFilter != nil && containsAnyPhrase(normBody, localFilter.BodyPrimaryCues))
	if !hasPrimary {
		return false
	}

	return containsAnyPhrase(normBody, universalBillingStatementBodySecondaryCues) ||
		(localFilter != nil && containsAnyPhrase(normBody, localFilter.BodySecondaryCues))
}

// IsStatementExtractionModel reports whether model is a statement exclusion marker.
func IsStatementExtractionModel(model string) bool {
	return model == ExtractionModelBillingStatement || model == ExtractionModelUserStatement
}

// IsValidAdmissionDraft enforces the universal draft validity invariant:
// positive minor amount and a 3-character trimmed currency code.
func IsValidAdmissionDraft(amountMinor int64, currency string) bool {
	return amountMinor > 0 && len(strings.TrimSpace(currency)) == 3
}

func normalizeAdmissionCurrency(currency string) string {
	return strings.ToUpper(strings.TrimSpace(currency))
}

func resolveAdmissionOccurredAt(candidateUtc *string, receivedAtUtc string) string {
	if candidateUtc != nil {
		trimmed := strings.TrimSpace(*candidateUtc)
		if IsValidUtcIsoSeconds(trimmed) {
			return trimmed
		}
	}
	return receivedAtUtc
}

// AdmissionEmail is the minimal email projection required for Email admission
// screening, LLM prompt construction, and transaction creation.
type AdmissionEmail struct {
	ID            string  `gorm:"column:id"`
	SenderID      *string `gorm:"column:sender_id"`
	RoleHint      *string `gorm:"column:role_hint"`
	FromAddress   string  `gorm:"column:from_address"`
	Subject       string  `gorm:"column:subject"`
	CleanedText   string  `gorm:"column:cleaned_text"`
	ReceivedAtUtc string  `gorm:"column:received_at_utc"`
}

// ScreenedEmail is an opaque proof that an email passed pre-LLM Email admission
// screening and carries the derived template key forward to post-LLM admission.
type ScreenedEmail struct {
	email    AdmissionEmail
	template EmailTemplateSignature
	screened bool
}

// ExtractionInput builds the per-email LLM prompt input from the shared batch
// context for this screened email.
func (s ScreenedEmail) ExtractionInput(gdb *gorm.DB, base llm.ExtractInput) llm.ExtractInput {
	return ExtractionInputForEmail(gdb, base, ExtractionEmail{
		EmailID:       s.email.ID,
		FromAddress:   s.email.FromAddress,
		Subject:       s.email.Subject,
		CleanedText:   s.email.CleanedText,
		ReceivedAtUtc: s.email.ReceivedAtUtc,
		SenderID:      s.email.SenderID,
	})
}

type AdmissionOutcome string

const (
	OutcomeAdmitted         AdmissionOutcome = "admitted"
	OutcomeBillingStatement AdmissionOutcome = "billing_statement"
	OutcomePolicyIgnored    AdmissionOutcome = "policy_ignored"
	// OutcomeSkippedDraft indicates an extracted draft held for user triage.
	// Uses the legacy "ghost" value for backward compatibility.
	OutcomeSkippedDraft   AdmissionOutcome = AdmissionOutcome(TriageStateSkippedDraft)
	OutcomeGhost          AdmissionOutcome = OutcomeSkippedDraft
	OutcomeNonTransaction AdmissionOutcome = "non_transaction"
)

// ScreeningResult reports the outcome of pre-LLM Email admission screening.
type ScreeningResult struct {
	NeedsLLM bool
	Outcome  AdmissionOutcome
	Screened ScreenedEmail
}

// AdmissionResult describes the persisted outcome of post-LLM admission or promotion.
type AdmissionResult struct {
	Outcome            AdmissionOutcome
	TransactionID      string
	CreatedProvisional *AccountSummary
}

func (r AdmissionResult) Admitted() bool { return r.Outcome == OutcomeAdmitted }

// StoredAdmissionDraft carries an already-extracted draft from email_extractions
// for ghost promotion and no-LLM ignored-email promotion.
type StoredAdmissionDraft struct {
	Email            AdmissionEmail
	EmailKind        string
	AmountMinor      *int64
	Currency         *string
	OccurredAtUtc    *string
	MerchantRaw      *string
	Category         *string
	PaymentMethodRaw *string
	BankAccountHint  *string
	LlmAccountID     *string
	AccountTypeGuess *string
	ReferenceCode    *string
}

// EmailAdmissionState is a lightweight projection of an email's admission state.
type EmailAdmissionState struct {
	EmailID         string `gorm:"column:email_id"`
	Status          string `gorm:"column:status"`
	ExtractionModel string `gorm:"column:extraction_model"`
	TriageState     string `gorm:"column:triage_state"`
	TransactionID   string `gorm:"column:transaction_id"`
}

func (s EmailAdmissionState) IsStatement() bool {
	return IsStatementExtractionModel(s.ExtractionModel)
}

func lookupTriagePolicyActionInTx(tx *gorm.DB, senderEmail, signatureKey string) (string, bool) {
	if senderEmail == "" || signatureKey == "" {
		return "", false
	}
	var action string
	err := tx.Raw(`
		SELECT action FROM sender_triage_policies
		WHERE sender_email = ? AND signature_key = ?
		LIMIT 1`, senderEmail, signatureKey,
	).Scan(&action).Error
	if err != nil || action == "" {
		return "", false
	}
	return action, true
}

// ScreenPendingEmail evaluates pre-LLM screening rules (billing statement filter
// followed by sender_triage_policies ignore lookup). When screened out, it opens
// db.RunImmediateTx, persists email_extractions and raw_emails.status, and invokes
// onSkipped(tx) inside the same transaction.
func ScreenPendingEmail(
	gdb *gorm.DB,
	email AdmissionEmail,
	countryCode *string,
	onSkipped func(tx *gorm.DB) error,
) (ScreeningResult, error) {
	if strings.TrimSpace(email.ID) == "" {
		return ScreeningResult{}, &ValidationError{Message: "email ID is required."}
	}

	if IsBillingStatementEmail(email.Subject, email.CleanedText, countryCode) {
		err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			if err := db.ReplaceEmailExtraction(tx, db.EmailExtraction{
				ID:              uuid.NewString(),
				EmailID:         email.ID,
				EmailKind:       string(RawEmailStatusNonTransaction),
				ExtractionModel: ExtractionModelBillingStatement,
				RawLlmJSON:      `{"email_kind":"non_transaction","reason":"billing_statement_filter"}`,
			}); err != nil {
				return err
			}
			if err := tx.Model(&db.RawEmail{}).Where("id = ?", email.ID).Updates(map[string]any{
				"status":        string(RawEmailStatusNonTransaction),
				"error_message": nil,
			}).Error; err != nil {
				return err
			}
			if onSkipped != nil {
				return onSkipped(tx)
			}
			return nil
		})
		if err != nil {
			return ScreeningResult{}, err
		}
		return ScreeningResult{NeedsLLM: false, Outcome: OutcomeBillingStatement}, nil
	}

	sig := DeriveEmailTemplateSignature(email.FromAddress, email.Subject, email.CleanedText)
	if preAction, hasPre := lookupTriagePolicyActionInTx(gdb, sig.SenderEmail, sig.SignatureKey); hasPre && preAction == string(TriagePolicyActionIgnore) {
		skipped := false
		err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			liveAction, hasLive := lookupTriagePolicyActionInTx(tx, sig.SenderEmail, sig.SignatureKey)
			if !hasLive || liveAction != string(TriagePolicyActionIgnore) {
				return nil
			}
			ignored := string(TriageStateIgnored)
			if err := db.ReplaceEmailExtraction(tx, db.EmailExtraction{
				ID:                   uuid.NewString(),
				EmailID:              email.ID,
				EmailKind:            string(RawEmailStatusNonTransaction),
				ExtractionModel:      ExtractionModelPolicyIgnore,
				RawLlmJSON:           `{}`,
				TriageSignatureKey:   &sig.SignatureKey,
				TriageSubjectPattern: &sig.SubjectPattern,
				TriageBodyCue:        &sig.BodyCue,
				TriageState:          &ignored,
			}); err != nil {
				return err
			}
			if err := tx.Model(&db.RawEmail{}).Where("id = ?", email.ID).Updates(map[string]any{
				"status":        string(RawEmailStatusNonTransaction),
				"error_message": nil,
			}).Error; err != nil {
				return err
			}
			if onSkipped != nil {
				if err := onSkipped(tx); err != nil {
					return err
				}
			}
			skipped = true
			return nil
		})
		if err != nil {
			return ScreeningResult{}, err
		}
		if skipped {
			return ScreeningResult{NeedsLLM: false, Outcome: OutcomePolicyIgnored}, nil
		}
	}

	return ScreeningResult{
		NeedsLLM: true,
		Screened: ScreenedEmail{
			email:    email,
			template: sig,
			screened: true,
		},
	}, nil
}

// AdmitLLMExtraction executes post-LLM admission inside the caller's write
// transaction. It re-reads live triage policy, enforces draft validity, persists
// email_extractions, and either admits a transaction or records the email as
// ignored, ghost, or non_transaction.
func AdmitLLMExtraction(
	tx *gorm.DB,
	screened ScreenedEmail,
	extracted llm.ExtractResult,
	extractionModel string,
) (AdmissionResult, error) {
	if !screened.screened || strings.TrimSpace(screened.email.ID) == "" {
		return AdmissionResult{}, &ValidationError{Message: "screened email is required."}
	}
	if strings.TrimSpace(extractionModel) == "" {
		return AdmissionResult{}, &ValidationError{Message: "extraction model is required."}
	}

	email := screened.email
	sig := screened.template
	liveAction, _ := lookupTriagePolicyActionInTx(tx, sig.SenderEmail, sig.SignatureKey)

	validDraft := IsValidAdmissionDraft(extracted.AmountMinor, extracted.Currency)
	currency := normalizeAdmissionCurrency(extracted.Currency)
	occurredAt := resolveAdmissionOccurredAt(&extracted.OccurredAtUtc, email.ReceivedAtUtc)

	shouldAdmit := liveAction != string(TriagePolicyActionIgnore) && (extracted.EmailKind != string(RawEmailStatusNonTransaction) || liveAction == string(TriagePolicyActionAdmit))
	if shouldAdmit && !validDraft {
		return AdmissionResult{}, &UnprocessableError{
			Message: "extraction matched admit rule without a valid positive amount and 3-letter currency",
		}
	}

	merchantRaw := strPtrOrNil(extracted.MerchantRaw)
	extraction := db.EmailExtraction{
		ID:                   uuid.NewString(),
		EmailID:              email.ID,
		EmailKind:            string(RawEmailStatusNonTransaction),
		MerchantRaw:          merchantRaw,
		PaymentMethodRaw:     extracted.PaymentMethodRaw,
		BankAccountHint:      extracted.BankAccountHint,
		LlmAccountID:         extracted.MatchedAccountID,
		ReferenceCode:        extracted.ReferenceCode,
		ExtractionModel:      extractionModel,
		RawLlmJSON:           extracted.RawJSON,
		AccountTypeGuess:     extracted.AccountTypeGuess,
		TriageSignatureKey:   &sig.SignatureKey,
		TriageSubjectPattern: &sig.SubjectPattern,
		TriageBodyCue:        &sig.BodyCue,
	}
	var canonicalCategory string
	if shouldAdmit || validDraft {
		canonicalCategory = ResolveKnownCategory(tx, extracted.Category)
		amt := extracted.AmountMinor
		extraction.AmountMinor = &amt
		extraction.Currency = &currency
		extraction.OccurredAtUtc = &occurredAt
		extraction.Category = &canonicalCategory
	}

	var outcome AdmissionOutcome
	switch {
	case shouldAdmit:
		extraction.EmailKind = ResolveEffectiveEmailRole(email.RoleHint, extracted.EmailKind, extracted.BankAccountHint)
		outcome = OutcomeAdmitted
	case liveAction == string(TriagePolicyActionIgnore):
		ignored := string(TriageStateIgnored)
		extraction.TriageState = &ignored
		outcome = OutcomePolicyIgnored
	case validDraft:
		skippedDraft := string(TriageStateSkippedDraft)
		extraction.TriageState = &skippedDraft
		outcome = OutcomeSkippedDraft
	default:
		outcome = OutcomeNonTransaction
	}

	if err := db.ReplaceEmailExtraction(tx, extraction); err != nil {
		return AdmissionResult{}, err
	}

	if !shouldAdmit {
		if err := tx.Model(&db.RawEmail{}).Where("id = ?", email.ID).Updates(map[string]any{
			"status":        string(RawEmailStatusNonTransaction),
			"error_message": nil,
		}).Error; err != nil {
			return AdmissionResult{}, err
		}
		return AdmissionResult{Outcome: outcome}, nil
	}

	txID, createdProv, err := admitTransactionInTx(tx, admitTransactionParams{
		email:         email,
		effectiveRole: extraction.EmailKind,
		amountMinor:   extracted.AmountMinor,
		currency:      currency,
		occurredAt:    occurredAt,
		merchantRaw:   merchantRaw,
		category:      canonicalCategory,
		bankHint:      extracted.BankAccountHint,
		pmRaw:         extracted.PaymentMethodRaw,
		llmAcctID:     extracted.MatchedAccountID,
		acctTypeGuess: extracted.AccountTypeGuess,
		refCode:       extracted.ReferenceCode,
	})
	if err != nil {
		return AdmissionResult{}, err
	}

	return AdmissionResult{
		Outcome:            OutcomeAdmitted,
		TransactionID:      txID,
		CreatedProvisional: createdProv,
	}, nil
}

// PromoteStoredDraft promotes an already-extracted email draft inside tx.
// It re-validates the draft, updates triage_state to 'promoted' without altering
// email_kind, admits the transaction with best-effort provisional account fallback,
// and marks raw_emails.status = 'extracted'.
func PromoteStoredDraft(
	tx *gorm.DB,
	draft StoredAdmissionDraft,
	nowUtc string,
) (AdmissionResult, error) {
	if strings.TrimSpace(draft.Email.ID) == "" {
		return AdmissionResult{}, &ValidationError{Message: "email ID is required."}
	}
	if draft.AmountMinor == nil || draft.Currency == nil || !IsValidAdmissionDraft(*draft.AmountMinor, *draft.Currency) {
		return AdmissionResult{}, &ConflictError{Message: "Email draft is no longer valid for promotion."}
	}

	currency := normalizeAdmissionCurrency(*draft.Currency)
	occurredAt := resolveAdmissionOccurredAt(draft.OccurredAtUtc, draft.Email.ReceivedAtUtc)
	rawCat := ""
	if draft.Category != nil {
		rawCat = *draft.Category
	}
	canonicalCategory := ResolveKnownCategory(tx, rawCat)
	effectiveRole := ResolveEffectiveEmailRole(draft.Email.RoleHint, draft.EmailKind, draft.BankAccountHint)

	res := tx.Model(&db.EmailExtraction{}).
		Where("email_id = ?", draft.Email.ID).
		Update("triage_state", string(TriageStatePromoted))
	if res.Error != nil {
		return AdmissionResult{}, res.Error
	}
	if res.RowsAffected == 0 {
		return AdmissionResult{}, &ConflictError{Message: "Email extraction is no longer available."}
	}

	txID, createdProv, err := admitTransactionInTx(tx, admitTransactionParams{
		email:         draft.Email,
		effectiveRole: effectiveRole,
		amountMinor:   *draft.AmountMinor,
		currency:      currency,
		occurredAt:    occurredAt,
		merchantRaw:   draft.MerchantRaw,
		category:      canonicalCategory,
		bankHint:      draft.BankAccountHint,
		pmRaw:         draft.PaymentMethodRaw,
		llmAcctID:     draft.LlmAccountID,
		acctTypeGuess: draft.AccountTypeGuess,
		refCode:       draft.ReferenceCode,
		nowUtc:        nowUtc,
	})
	if err != nil {
		return AdmissionResult{}, err
	}

	return AdmissionResult{
		Outcome:            OutcomeAdmitted,
		TransactionID:      txID,
		CreatedProvisional: createdProv,
	}, nil
}

// PromoteExtractedEmail promotes an email using a fresh LLM extraction inside tx.
// It validates the draft, replaces email_extractions with email_kind = effectiveRole
// and triage_state = 'promoted', admits the transaction with best-effort provisional
// account fallback, and marks raw_emails.status = 'extracted'.
func PromoteExtractedEmail(
	tx *gorm.DB,
	email AdmissionEmail,
	extracted llm.ExtractResult,
	extractionModel string,
	nowUtc string,
) (AdmissionResult, error) {
	if strings.TrimSpace(email.ID) == "" {
		return AdmissionResult{}, &ValidationError{Message: "email ID is required."}
	}
	if strings.TrimSpace(extractionModel) == "" {
		return AdmissionResult{}, &ValidationError{Message: "extraction model is required."}
	}
	if !IsValidAdmissionDraft(extracted.AmountMinor, extracted.Currency) {
		return AdmissionResult{}, &UnprocessableError{
			Message: "Could not extract a valid transaction amount and currency from this email.",
		}
	}

	currency := normalizeAdmissionCurrency(extracted.Currency)
	occurredAt := resolveAdmissionOccurredAt(&extracted.OccurredAtUtc, email.ReceivedAtUtc)
	merchantRaw := strPtrOrNil(extracted.MerchantRaw)
	canonicalCategory := ResolveKnownCategory(tx, extracted.Category)
	effectiveRole := ResolveEffectiveEmailRole(email.RoleHint, extracted.EmailKind, extracted.BankAccountHint)
	sig := DeriveEmailTemplateSignature(email.FromAddress, email.Subject, email.CleanedText)
	promoted := string(TriageStatePromoted)
	amt := extracted.AmountMinor

	if err := db.ReplaceEmailExtraction(tx, db.EmailExtraction{
		ID:                   uuid.NewString(),
		EmailID:              email.ID,
		EmailKind:            effectiveRole,
		AmountMinor:          &amt,
		Currency:             &currency,
		OccurredAtUtc:        &occurredAt,
		MerchantRaw:          merchantRaw,
		Category:             &canonicalCategory,
		PaymentMethodRaw:     extracted.PaymentMethodRaw,
		BankAccountHint:      extracted.BankAccountHint,
		LlmAccountID:         extracted.MatchedAccountID,
		ReferenceCode:        extracted.ReferenceCode,
		ExtractionModel:      extractionModel,
		RawLlmJSON:           extracted.RawJSON,
		AccountTypeGuess:     extracted.AccountTypeGuess,
		TriageSignatureKey:   &sig.SignatureKey,
		TriageSubjectPattern: &sig.SubjectPattern,
		TriageBodyCue:        &sig.BodyCue,
		TriageState:          &promoted,
	}); err != nil {
		return AdmissionResult{}, err
	}

	txID, createdProv, err := admitTransactionInTx(tx, admitTransactionParams{
		email:         email,
		effectiveRole: effectiveRole,
		amountMinor:   amt,
		currency:      currency,
		occurredAt:    occurredAt,
		merchantRaw:   merchantRaw,
		category:      canonicalCategory,
		bankHint:      extracted.BankAccountHint,
		pmRaw:         extracted.PaymentMethodRaw,
		llmAcctID:     extracted.MatchedAccountID,
		acctTypeGuess: extracted.AccountTypeGuess,
		refCode:       extracted.ReferenceCode,
		nowUtc:        nowUtc,
	})
	if err != nil {
		return AdmissionResult{}, err
	}

	return AdmissionResult{
		Outcome:            OutcomeAdmitted,
		TransactionID:      txID,
		CreatedProvisional: createdProv,
	}, nil
}

type admitTransactionParams struct {
	email         AdmissionEmail
	effectiveRole string
	amountMinor   int64
	currency      string
	occurredAt    string
	merchantRaw   *string
	category      string
	bankHint      *string
	pmRaw         *string
	llmAcctID     *string
	acctTypeGuess *string
	refCode       *string
	nowUtc        string
}

func admitTransactionInTx(tx *gorm.DB, p admitTransactionParams) (txID string, createdProv *AccountSummary, err error) {
	acctID := MatchAccountForExtraction(tx, p.email.SenderID, p.llmAcctID)
	if acctID == nil {
		prov, spErr := createProvisionalAccountBestEffortInTx(tx, ProvisionalAccountParams{
			FromAddress:      p.email.FromAddress,
			BankAccountHint:  p.bankHint,
			PaymentMethod:    p.pmRaw,
			AccountTypeGuess: p.acctTypeGuess,
			Currency:         &p.currency,
		})
		if spErr != nil {
			return "", nil, spErr
		}
		if prov != nil {
			id := prov.ID
			acctID = &id
			createdProv = prov
		}
	}

	rawMerchant := ""
	if p.merchantRaw != nil {
		rawMerchant = strings.TrimSpace(*p.merchantRaw)
	}
	txID, err = SaveExtractedTransactionInTx(tx, ExtractedTransactionInput{
		EmailID:           p.email.ID,
		EmailKind:         p.effectiveRole,
		AmountMinor:       p.amountMinor,
		Currency:          p.currency,
		OccurredAtUtc:     p.occurredAt,
		MerchantRaw:       rawMerchant,
		Category:          p.category,
		ReferenceCode:     p.refCode,
		ResolvedAccountID: acctID,
		NowUtc:            p.nowUtc,
	})
	if err != nil {
		return "", nil, err
	}

	if err := tx.Model(&db.RawEmail{}).
		Where("id = ?", p.email.ID).
		Updates(map[string]any{"status": string(RawEmailStatusExtracted), "error_message": nil}).Error; err != nil {
		return "", nil, err
	}
	return txID, createdProv, nil
}

func createProvisionalAccountBestEffortInTx(tx *gorm.DB, params ProvisionalAccountParams) (*AccountSummary, error) {
	const sp = "sp_prov_acct"
	if err := tx.Exec("SAVEPOINT " + sp).Error; err != nil {
		return nil, err
	}
	prov, provErr := CreateProvisionalAccountForExtractionInTx(tx, params)
	if provErr != nil {
		if tx.Statement != nil && tx.Statement.Context != nil && tx.Statement.Context.Err() != nil {
			_ = tx.Exec("ROLLBACK TO SAVEPOINT " + sp).Error
			_ = tx.Exec("RELEASE SAVEPOINT " + sp).Error
			return nil, tx.Statement.Context.Err()
		}
		if rbErr := tx.Exec("ROLLBACK TO SAVEPOINT " + sp).Error; rbErr != nil {
			return nil, rbErr
		}
		if relErr := tx.Exec("RELEASE SAVEPOINT " + sp).Error; relErr != nil {
			return nil, relErr
		}
		return nil, nil
	}
	if relErr := tx.Exec("RELEASE SAVEPOINT " + sp).Error; relErr != nil {
		return nil, relErr
	}
	return prov, nil
}

// LoadEmailAdmissionStates reads lightweight admission state for the given email IDs,
// deduplicating input IDs so callers can check len(states) == len(uniqueIDs).
func LoadEmailAdmissionStates(gdb *gorm.DB, emailIDs []string) ([]EmailAdmissionState, error) {
	seen := make(map[string]struct{}, len(emailIDs))
	unique := make([]string, 0, len(emailIDs))
	for _, id := range emailIDs {
		id = strings.TrimSpace(id)
		if id == "" {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		unique = append(unique, id)
	}
	if len(unique) == 0 {
		return []EmailAdmissionState{}, nil
	}

	var rows []EmailAdmissionState
	if err := gdb.Raw(`
		SELECT re.id AS email_id,
		       re.status,
		       COALESCE(ee.extraction_model, '') AS extraction_model,
		       COALESCE(ee.triage_state, '') AS triage_state,
		       COALESCE(ts.transaction_id, '') AS transaction_id
		FROM raw_emails re
		LEFT JOIN email_extractions ee ON ee.email_id = re.id
		LEFT JOIN transaction_sources ts ON ts.email_id = re.id
		WHERE re.id IN ?`, unique).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

// MarkEmailAdmittedToTransfer updates email state when an email is attached as
// evidence to a transfer transaction.
func MarkEmailAdmittedToTransfer(tx *gorm.DB, emailID string) error {
	if err := tx.Model(&db.RawEmail{}).Where("id = ?", emailID).
		Updates(map[string]any{"status": string(RawEmailStatusExtracted), "error_message": nil}).Error; err != nil {
		return err
	}
	return tx.Model(&db.EmailExtraction{}).Where("email_id = ?", emailID).
		Update("triage_state", nil).Error
}

// MarkEmailAsStatement marks an email as a user-identified statement notice.
// Idempotent even when no prior email_extractions row existed.
func MarkEmailAsStatement(tx *gorm.DB, emailID string) error {
	if err := tx.Model(&db.RawEmail{}).Where("id = ?", emailID).
		Updates(map[string]any{"status": string(RawEmailStatusNonTransaction), "error_message": nil}).Error; err != nil {
		return err
	}
	res := tx.Model(&db.EmailExtraction{}).Where("email_id = ?", emailID).Updates(map[string]any{
		"email_kind":       string(RawEmailStatusNonTransaction),
		"triage_state":     nil,
		"extraction_model": ExtractionModelUserStatement,
	})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return db.ReplaceEmailExtraction(tx, db.EmailExtraction{
			ID:              uuid.NewString(),
			EmailID:         emailID,
			EmailKind:       string(RawEmailStatusNonTransaction),
			ExtractionModel: ExtractionModelUserStatement,
			RawLlmJSON:      `{}`,
		})
	}
	return nil
}

const paymentRecoveryBase = `
	FROM raw_emails re
	JOIN email_extractions ee ON ee.email_id = re.id
	WHERE re.status = '` + string(RawEmailStatusNonTransaction) + `'
	  AND (ee.triage_state IS NULL OR ee.triage_state = '` + string(TriageStateSkippedDraft) + `')
	  AND ` + nonStatementExtractionSQL + `
	  AND NOT EXISTS (SELECT 1 FROM transaction_sources ts WHERE ts.email_id = re.id)`

const withoutPaymentDraft = ` AND NOT ` + validTriageDraftSQL

func ListSkippedPaymentEmails(gdb *gorm.DB, page, pageSize int) (*PaginatedSkippedTransactionsResponse, error) {
	page = max(1, page)
	if pageSize <= 0 {
		pageSize = 25
	}
	pageSize = min(pageSize, maxSkippedDraftRowsPerPage)
	result := PaginatedSkippedTransactionsResponse{
		Items: []GhostRowItem{}, Page: page, PageSize: pageSize,
	}
	err := gdb.Transaction(func(tx *gorm.DB) error {
		where := paymentRecoveryBase + withoutPaymentDraft
		if err := tx.Raw("SELECT COUNT(*) " + where).Scan(&result.TotalCount).Error; err != nil {
			return err
		}
		if result.TotalCount == 0 || int64(page-1) > (result.TotalCount-1)/int64(pageSize) {
			return nil
		}
		return tx.Raw(`
			SELECT re.id AS email_id, re.from_address, re.from_address AS sender_email,
			       re.subject, re.received_at_utc AS occurred_at_utc
			`+where+`
			ORDER BY re.internal_date_ms DESC, re.id DESC LIMIT ? OFFSET ?`,
			pageSize, (page-1)*pageSize).Scan(&result.Items).Error
	})
	if err != nil {
		return nil, err
	}
	return &result, nil
}

func GetSkippedPaymentEmailBody(gdb *gorm.DB, emailID string) (string, error) {
	var result struct{ CleanedText string }
	query := gdb.Raw("SELECT re.cleaned_text "+paymentRecoveryBase+" AND re.id = ?", emailID).Scan(&result)
	if query.Error != nil {
		return "", query.Error
	}
	if query.RowsAffected == 0 {
		return "", &NotFoundError{Message: "This skipped email is no longer available."}
	}
	return result.CleanedText, nil
}
