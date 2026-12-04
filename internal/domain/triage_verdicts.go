package domain

import (
	"errors"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"portspendernote/internal/db"
)

type validatedTriageVerdict struct {
	emailID            string
	action             TriageAction
	targetPolicyAction TriagePolicyAction
	rangeStartUtc      string
	rangeEndUtc        string
}

func validateTriageVerdictInput(gdb *gorm.DB, input ApplyTriageVerdictInput) (validatedTriageVerdict, error) {
	emailID := strings.TrimSpace(input.EmailID)
	if emailID == "" {
		return validatedTriageVerdict{}, &ValidationError{Message: "emailId is required."}
	}

	action := TriageAction(strings.TrimSpace(input.Action))
	var targetPolicyAction TriagePolicyAction
	switch action {
	case TriageActionPromote:
		targetPolicyAction = TriagePolicyActionAdmit
	case TriageActionIgnore:
		targetPolicyAction = TriagePolicyActionIgnore
	default:
		return validatedTriageVerdict{}, &ValidationError{Message: "action must be 'promote' or 'ignore'."}
	}

	var rangeStartUtc, rangeEndUtc string
	if strings.TrimSpace(input.StartDate) != "" || strings.TrimSpace(input.EndDate) != "" {
		tzPtr, _, err := getLocaleConfig(gdb)
		if err != nil {
			return validatedTriageVerdict{}, err
		}
		tz := "UTC"
		if tzPtr != nil && strings.TrimSpace(*tzPtr) != "" {
			tz = strings.TrimSpace(*tzPtr)
		}
		rangeStartUtc, rangeEndUtc, err = GetDateRangeUtcBounds(input.StartDate, input.EndDate, tz)
		if err != nil {
			return validatedTriageVerdict{}, &ValidationError{Message: err.Error()}
		}
	}

	return validatedTriageVerdict{
		emailID:            emailID,
		action:             action,
		targetPolicyAction: targetPolicyAction,
		rangeStartUtc:      rangeStartUtc,
		rangeEndUtc:        rangeEndUtc,
	}, nil
}

func loadTriageCandidateInTx(tx *gorm.DB, emailID string) (triageCandidateRow, error) {
	var rows []triageCandidateRow
	if err := tx.Raw(`
		SELECT`+triageCandidateColumns+`
		FROM raw_emails re
		LEFT JOIN senders s ON s.id = re.sender_id
		LEFT JOIN email_extractions ee ON ee.email_id = re.id
		WHERE re.id = ?
		LIMIT 1`, emailID,
	).Scan(&rows).Error; err != nil {
		return triageCandidateRow{}, err
	}
	if len(rows) == 0 {
		return triageCandidateRow{}, &NotFoundError{Message: "Email not found."}
	}
	return rows[0], nil
}

func isEligibleSkippedDraft(target triageCandidateRow) bool {
	return target.RawStatus == string(RawEmailStatusNonTransaction) &&
		target.TriageState != nil &&
		*target.TriageState == string(TriageStateSkippedDraft) &&
		!IsStatementExtractionModel(target.ExtractionModel) &&
		target.AmountMinor != nil &&
		target.Currency != nil &&
		IsValidAdmissionDraft(*target.AmountMinor, *target.Currency)
}

func resolveTriageSignature(target triageCandidateRow) EmailTemplateSignature {
	sig := DeriveEmailTemplateSignature(target.FromAddress, target.Subject, target.CleanedText)
	if target.TriageSignatureKey != nil && strings.TrimSpace(*target.TriageSignatureKey) != "" {
		sig.SignatureKey = strings.TrimSpace(*target.TriageSignatureKey)
	}
	if target.TriageSubjectPattern != nil && strings.TrimSpace(*target.TriageSubjectPattern) != "" {
		sig.SubjectPattern = strings.TrimSpace(*target.TriageSubjectPattern)
	}
	if target.TriageBodyCue != nil && *target.TriageBodyCue != "" {
		sig.BodyCue = *target.TriageBodyCue
	}
	return sig
}

func upsertSenderTriagePolicyInTx(
	tx *gorm.DB,
	sig EmailTemplateSignature,
	targetPolicyAction TriagePolicyAction,
	nowUtc string,
) (db.SenderTriagePolicy, TriagePriorPolicyState, error) {
	var existingPolicy db.SenderTriagePolicy
	prior := TriagePriorPolicyState{}
	policyErr := tx.Where("sender_email = ? AND signature_key = ?", sig.SenderEmail, sig.SignatureKey).First(&existingPolicy).Error
	if policyErr == nil {
		prior.Existed = true
		prior.Action = existingPolicy.Action
		if err := tx.Model(&db.SenderTriagePolicy{}).Where("id = ?", existingPolicy.ID).Updates(map[string]any{
			"subject_pattern": sig.SubjectPattern,
			"body_cue":        sig.BodyCue,
			"action":          string(targetPolicyAction),
			"updated_at_utc":  nowUtc,
		}).Error; err != nil {
			return db.SenderTriagePolicy{}, TriagePriorPolicyState{}, err
		}
		existingPolicy.SubjectPattern = sig.SubjectPattern
		existingPolicy.BodyCue = sig.BodyCue
		existingPolicy.Action = string(targetPolicyAction)
		existingPolicy.UpdatedAtUtc = nowUtc
		return existingPolicy, prior, nil
	}
	if !errors.Is(policyErr, gorm.ErrRecordNotFound) {
		return db.SenderTriagePolicy{}, TriagePriorPolicyState{}, policyErr
	}

	existingPolicy = db.SenderTriagePolicy{
		ID:             uuid.NewString(),
		SenderEmail:    sig.SenderEmail,
		SignatureKey:   sig.SignatureKey,
		SubjectPattern: sig.SubjectPattern,
		BodyCue:        sig.BodyCue,
		Action:         string(targetPolicyAction),
		CreatedAtUtc:   nowUtc,
		UpdatedAtUtc:   nowUtc,
	}
	if err := tx.Create(&existingPolicy).Error; err != nil {
		return db.SenderTriagePolicy{}, TriagePriorPolicyState{}, err
	}
	return existingPolicy, prior, nil
}

func listEligibleSkippedSiblingsInTx(tx *gorm.DB, signatureKey string) ([]triageCandidateRow, error) {
	var rawSiblings []triageCandidateRow
	if err := tx.Raw(`
		SELECT`+triageCandidateColumns+`
		FROM raw_emails re
		LEFT JOIN senders s ON s.id = re.sender_id
		JOIN email_extractions ee ON ee.email_id = re.id
		WHERE re.status = '`+string(RawEmailStatusNonTransaction)+`'
		  AND ee.triage_signature_key = ?
		  AND ee.triage_state = '`+string(TriageStateSkippedDraft)+`'
		  AND `+nonStatementExtractionSQL+`
		  AND `+validTriageDraftSQL+`
		ORDER BY re.internal_date_ms ASC, re.id ASC`,
		signatureKey,
	).Scan(&rawSiblings).Error; err != nil {
		return nil, err
	}
	return rawSiblings, nil
}

type siblingVerdictOutcome struct {
	affectedEmailIDs      []string
	createdTxIDs          []string
	createdProvAccountIDs []string
	outOfRangeCount       int
}

func applyVerdictToSiblingsInTx(
	tx *gorm.DB,
	siblings []triageCandidateRow,
	senderEmail string,
	action TriageAction,
	rangeStartUtc, rangeEndUtc, nowUtc string,
) (siblingVerdictOutcome, error) {
	outcome := siblingVerdictOutcome{
		affectedEmailIDs:      make([]string, 0, len(siblings)),
		createdTxIDs:          make([]string, 0, len(siblings)),
		createdProvAccountIDs: make([]string, 0),
	}

	for _, sib := range siblings {
		if NormalizeSenderEmail(sib.FromAddress) != senderEmail {
			continue
		}
		outcome.affectedEmailIDs = append(outcome.affectedEmailIDs, sib.EmailID)

		if action == TriageActionIgnore {
			effOcc := resolveAdmissionOccurredAt(sib.OccurredAtUtc, sib.ReceivedAtUtc)
			if !isWithinRangeUtc(effOcc, rangeStartUtc, rangeEndUtc) {
				outcome.outOfRangeCount++
			}
			continue
		}

		occurredAt := resolveAdmissionOccurredAt(sib.OccurredAtUtc, sib.ReceivedAtUtc)
		admitted, saveErr := PromoteStoredDraft(tx, sib.toStoredAdmissionDraft(), nowUtc)
		if saveErr != nil {
			return siblingVerdictOutcome{}, saveErr
		}
		if admitted.CreatedProvisional != nil {
			outcome.createdProvAccountIDs = append(outcome.createdProvAccountIDs, admitted.CreatedProvisional.ID)
		}
		outcome.createdTxIDs = append(outcome.createdTxIDs, admitted.TransactionID)
		if !isWithinRangeUtc(occurredAt, rangeStartUtc, rangeEndUtc) {
			outcome.outOfRangeCount++
		}
	}

	if action == TriageActionIgnore && len(outcome.affectedEmailIDs) > 0 {
		if err := tx.Model(&db.EmailExtraction{}).
			Where("email_id IN ?", outcome.affectedEmailIDs).
			Update("triage_state", string(TriageStateIgnored)).Error; err != nil {
			return siblingVerdictOutcome{}, err
		}
	}

	return outcome, nil
}

func ApplyTriageVerdict(gdb *gorm.DB, input ApplyTriageVerdictInput) (*TriageVerdictResult, error) {
	v, err := validateTriageVerdictInput(gdb, input)
	if err != nil {
		return nil, err
	}

	var result *TriageVerdictResult
	err = db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		target, err := loadTriageCandidateInTx(tx, v.emailID)
		if err != nil {
			return err
		}
		if !isEligibleSkippedDraft(target) {
			return &ConflictError{Message: "Email is no longer an eligible unjudged skipped item."}
		}

		sig := resolveTriageSignature(target)
		nowUtc := NowUtcIsoSeconds()

		existingPolicy, prior, err := upsertSenderTriagePolicyInTx(tx, sig, v.targetPolicyAction, nowUtc)
		if err != nil {
			return err
		}

		rawSiblings, err := listEligibleSkippedSiblingsInTx(tx, sig.SignatureKey)
		if err != nil {
			return err
		}

		applied, err := applyVerdictToSiblingsInTx(
			tx, rawSiblings, sig.SenderEmail, v.action, v.rangeStartUtc, v.rangeEndUtc, nowUtc,
		)
		if err != nil {
			return err
		}

		policyView, err := buildSenderTriagePolicyView(tx, existingPolicy)
		if err != nil {
			return err
		}

		result = &TriageVerdictResult{
			Policy:                policyView,
			AffectedEmailIDs:      applied.affectedEmailIDs,
			CreatedTransactionIDs: applied.createdTxIDs,
			AffectedCount:         len(applied.affectedEmailIDs),
			OutOfRangeCount:       applied.outOfRangeCount,
			UndoPayload: TriageUndoPayload{
				Action:                       string(v.action),
				SenderEmail:                  sig.SenderEmail,
				SignatureKey:                 sig.SignatureKey,
				SubjectPattern:               sig.SubjectPattern,
				BodyCue:                      sig.BodyCue,
				PriorPolicy:                  prior,
				AffectedEmailIDs:             applied.affectedEmailIDs,
				CreatedTransactionIDs:        applied.createdTxIDs,
				CreatedProvisionalAccountIDs: applied.createdProvAccountIDs,
			},
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return result, nil
}

type validatedTriageUndo struct {
	action               TriageAction
	senderEmail          string
	signatureKey         string
	expectedPolicyAction TriagePolicyAction
	expectedEmailStatus  RawEmailStatus
	expectedTriageState  TriageState
}

func validateTriageUndoInput(payload TriageUndoPayload) (validatedTriageUndo, error) {
	action := TriageAction(payload.Action)
	if action != TriageActionPromote && action != TriageActionIgnore {
		return validatedTriageUndo{}, &ValidationError{Message: "Invalid undo action."}
	}
	senderEmail := strings.ToLower(strings.TrimSpace(payload.SenderEmail))
	sigKey := strings.TrimSpace(payload.SignatureKey)
	if senderEmail == "" || sigKey == "" || len(payload.AffectedEmailIDs) == 0 {
		return validatedTriageUndo{}, &ValidationError{Message: "Incomplete triage undo payload."}
	}

	out := validatedTriageUndo{
		action:               action,
		senderEmail:          senderEmail,
		signatureKey:         sigKey,
		expectedPolicyAction: TriagePolicyActionAdmit,
		expectedEmailStatus:  RawEmailStatusExtracted,
		expectedTriageState:  TriageStatePromoted,
	}
	if action == TriageActionIgnore {
		out.expectedPolicyAction = TriagePolicyActionIgnore
		out.expectedEmailStatus = RawEmailStatusNonTransaction
		out.expectedTriageState = TriageStateIgnored
	}
	return out, nil
}

func verifyUndoPolicyAndEmailStatesInTx(
	tx *gorm.DB,
	v validatedTriageUndo,
	affectedEmailIDs []string,
) (db.SenderTriagePolicy, error) {
	var policy db.SenderTriagePolicy
	if err := tx.Where("sender_email = ? AND signature_key = ?", v.senderEmail, v.signatureKey).First(&policy).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return db.SenderTriagePolicy{}, &ConflictError{Message: "Triage policy was removed or changed; cannot undo."}
		}
		return db.SenderTriagePolicy{}, err
	}
	if policy.Action != string(v.expectedPolicyAction) {
		return db.SenderTriagePolicy{}, &ConflictError{Message: "Triage policy was changed after this verdict; cannot undo."}
	}

	type emailStateRow struct {
		EmailID     string  `gorm:"column:email_id"`
		Status      string  `gorm:"column:status"`
		TriageState *string `gorm:"column:triage_state"`
	}
	var emailStates []emailStateRow
	if err := tx.Raw(`
		SELECT re.id AS email_id, re.status, ee.triage_state
		FROM raw_emails re
		JOIN email_extractions ee ON ee.email_id = re.id
		WHERE re.id IN ?`, affectedEmailIDs,
	).Scan(&emailStates).Error; err != nil {
		return db.SenderTriagePolicy{}, err
	}
	if len(emailStates) != len(affectedEmailIDs) {
		return db.SenderTriagePolicy{}, &ConflictError{Message: "One or more affected emails no longer exist; cannot undo."}
	}
	for _, es := range emailStates {
		if es.Status != string(v.expectedEmailStatus) || es.TriageState == nil || *es.TriageState != string(v.expectedTriageState) {
			return db.SenderTriagePolicy{}, &ConflictError{Message: "One or more affected emails were modified after this verdict; cannot undo."}
		}
	}
	return policy, nil
}

func revertPromotedTransactionsInTx(tx *gorm.DB, affectedEmailIDs, createdTransactionIDs []string) error {
	if len(createdTransactionIDs) != len(affectedEmailIDs) {
		return &ConflictError{Message: "Promoted transaction list does not match affected emails; cannot undo."}
	}
	var txs []db.Transaction
	if err := tx.Where("id IN ?", createdTransactionIDs).Find(&txs).Error; err != nil {
		return err
	}
	if len(txs) != len(createdTransactionIDs) {
		return &ConflictError{Message: "One or more promoted transactions were already deleted; cannot undo."}
	}
	for _, tRow := range txs {
		if tRow.ManualOverride != 0 || tRow.Reviewed != 0 || tRow.RemarkUserEdited {
			return &ConflictError{Message: "Promoted transactions were edited or reviewed; cannot undo."}
		}
	}

	var srcRows []db.TransactionSource
	if err := tx.Where("transaction_id IN ?", createdTransactionIDs).Find(&srcRows).Error; err != nil {
		return err
	}
	if len(srcRows) != len(createdTransactionIDs) {
		return &ConflictError{Message: "Promoted transactions were merged or split; cannot undo."}
	}
	allowedEmails := make(map[string]struct{}, len(affectedEmailIDs))
	for _, id := range affectedEmailIDs {
		allowedEmails[id] = struct{}{}
	}
	txSeen := make(map[string]int, len(createdTransactionIDs))
	for _, src := range srcRows {
		if _, ok := allowedEmails[src.EmailID]; !ok {
			return &ConflictError{Message: "Promoted transaction sources were modified; cannot undo."}
		}
		txSeen[src.TransactionID]++
		if txSeen[src.TransactionID] > 1 {
			return &ConflictError{Message: "Promoted transaction was merged with another email; cannot undo."}
		}
	}

	return tx.Where("id IN ?", createdTransactionIDs).Delete(&db.Transaction{}).Error
}

func cleanupOrphanedProvisionalAccountsInTx(tx *gorm.DB, accountIDs []string) error {
	for _, acctID := range accountIDs {
		var acct db.Account
		if err := tx.Select("id, status").Where("id = ?", acctID).First(&acct).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				continue
			}
			return err
		}
		if acct.Status != "provisional" {
			continue
		}
		hasLedgerRows, err := hasAccountLedgerRows(tx, acctID)
		if err != nil {
			return err
		}
		var senderRefCnt int64
		if err := tx.Model(&db.Sender{}).Where("default_account_id = ?", acctID).Count(&senderRefCnt).Error; err != nil {
			return err
		}
		if !hasLedgerRows && senderRefCnt == 0 {
			if err := tx.Where("id = ?", acctID).Delete(&db.Account{}).Error; err != nil {
				return err
			}
		}
	}
	return nil
}

func restorePriorPolicyInTx(tx *gorm.DB, policyID string, prior TriagePriorPolicyState) error {
	if !prior.Existed {
		return tx.Where("id = ?", policyID).Delete(&db.SenderTriagePolicy{}).Error
	}
	return tx.Model(&db.SenderTriagePolicy{}).Where("id = ?", policyID).Updates(map[string]any{
		"action":         prior.Action,
		"updated_at_utc": NowUtcIsoSeconds(),
	}).Error
}

func UndoTriageVerdict(gdb *gorm.DB, input TriageUndoInput) (*TriageUndoResult, error) {
	payload := input.UndoPayload
	v, err := validateTriageUndoInput(payload)
	if err != nil {
		return nil, err
	}

	var restoredCount int
	err = db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		policy, err := verifyUndoPolicyAndEmailStatesInTx(tx, v, payload.AffectedEmailIDs)
		if err != nil {
			return err
		}

		if v.action == TriageActionPromote {
			if err := revertPromotedTransactionsInTx(tx, payload.AffectedEmailIDs, payload.CreatedTransactionIDs); err != nil {
				return err
			}
		}

		if err := tx.Model(&db.RawEmail{}).
			Where("id IN ?", payload.AffectedEmailIDs).
			Updates(map[string]any{"status": string(RawEmailStatusNonTransaction), "error_message": nil}).Error; err != nil {
			return err
		}
		if err := tx.Model(&db.EmailExtraction{}).
			Where("email_id IN ?", payload.AffectedEmailIDs).
			Update("triage_state", string(TriageStateSkippedDraft)).Error; err != nil {
			return err
		}

		if err := cleanupOrphanedProvisionalAccountsInTx(tx, payload.CreatedProvisionalAccountIDs); err != nil {
			return err
		}

		if err := restorePriorPolicyInTx(tx, policy.ID, payload.PriorPolicy); err != nil {
			return err
		}

		restoredCount = len(payload.AffectedEmailIDs)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &TriageUndoResult{Ok: true, RestoredCount: restoredCount}, nil
}
