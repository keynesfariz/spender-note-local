package domain

import (
	"errors"
	"strings"

	"gorm.io/gorm"

	"portspendernote/internal/db"
)

func buildSenderTriagePolicyView(tx *gorm.DB, pol db.SenderTriagePolicy) (SenderTriagePolicyView, error) {
	type stateCountRow struct {
		FromAddress string  `gorm:"column:from_address"`
		TriageState *string `gorm:"column:triage_state"`
	}
	var rows []stateCountRow
	if err := tx.Raw(`
		SELECT re.from_address, ee.triage_state
		FROM raw_emails re
		JOIN email_extractions ee ON ee.email_id = re.id
		WHERE re.status = '`+string(RawEmailStatusNonTransaction)+`'
		  AND ee.triage_signature_key = ?
		  AND ee.triage_state IN ('`+string(TriageStateIgnored)+`', '`+string(TriageStateSkippedDraft)+`')`,
		pol.SignatureKey,
	).Scan(&rows).Error; err != nil {
		return SenderTriagePolicyView{}, err
	}
	var ignoredCnt, skippedDraftCnt int64
	for _, r := range rows {
		if NormalizeSenderEmail(r.FromAddress) != pol.SenderEmail || r.TriageState == nil {
			continue
		}
		if *r.TriageState == string(TriageStateIgnored) {
			ignoredCnt++
		} else if *r.TriageState == string(TriageStateSkippedDraft) {
			skippedDraftCnt++
		}
	}
	return SenderTriagePolicyView{
		ID:             pol.ID,
		SenderEmail:    pol.SenderEmail,
		SignatureKey:   pol.SignatureKey,
		SubjectPattern: pol.SubjectPattern,
		BodyCue:        pol.BodyCue,
		Action:         pol.Action,
		IgnoredCount:   ignoredCnt,
		GhostCount:     skippedDraftCnt,
		CreatedAtUtc:   pol.CreatedAtUtc,
		UpdatedAtUtc:   pol.UpdatedAtUtc,
	}, nil
}

func ListTriagePolicies(gdb *gorm.DB, params ListTriagePoliciesParams) ([]SenderTriagePolicyView, error) {
	var policies []db.SenderTriagePolicy
	q := gdb.Model(&db.SenderTriagePolicy{})
	if s := strings.TrimSpace(params.SenderEmail); s != "" {
		q = q.Where("sender_email = ?", NormalizeSenderEmail(s))
	}
	if search := strings.TrimSpace(params.Search); search != "" {
		like := "%" + strings.ToLower(search) + "%"
		q = q.Where("(LOWER(sender_email) LIKE ? OR LOWER(subject_pattern) LIKE ? OR LOWER(body_cue) LIKE ?)", like, like, like)
	}
	if err := q.Order("updated_at_utc DESC, sender_email ASC").Find(&policies).Error; err != nil {
		return nil, err
	}
	if len(policies) == 0 {
		return []SenderTriagePolicyView{}, nil
	}

	sigKeys := make([]string, 0, len(policies))
	seenSig := make(map[string]struct{}, len(policies))
	for _, pol := range policies {
		if _, ok := seenSig[pol.SignatureKey]; !ok {
			seenSig[pol.SignatureKey] = struct{}{}
			sigKeys = append(sigKeys, pol.SignatureKey)
		}
	}

	type batchStateRow struct {
		SignatureKey string  `gorm:"column:triage_signature_key"`
		FromAddress  string  `gorm:"column:from_address"`
		TriageState  *string `gorm:"column:triage_state"`
	}
	var stateRows []batchStateRow
	if err := gdb.Raw(`
		SELECT ee.triage_signature_key, re.from_address, ee.triage_state
		FROM raw_emails re
		JOIN email_extractions ee ON ee.email_id = re.id
		WHERE re.status = '`+string(RawEmailStatusNonTransaction)+`'
		  AND ee.triage_signature_key IN ?
		  AND ee.triage_state IN ('`+string(TriageStateIgnored)+`', '`+string(TriageStateSkippedDraft)+`')`,
		sigKeys,
	).Scan(&stateRows).Error; err != nil {
		return nil, err
	}

	type policyStateCounts struct {
		ignored      int64
		skippedDraft int64
	}
	countsByKey := make(map[string]policyStateCounts, len(policies))
	for _, r := range stateRows {
		if r.TriageState == nil {
			continue
		}
		k := NormalizeSenderEmail(r.FromAddress) + "\n" + r.SignatureKey
		c := countsByKey[k]
		if *r.TriageState == string(TriageStateIgnored) {
			c.ignored++
		} else if *r.TriageState == string(TriageStateSkippedDraft) {
			c.skippedDraft++
		}
		countsByKey[k] = c
	}

	out := make([]SenderTriagePolicyView, 0, len(policies))
	for _, pol := range policies {
		c := countsByKey[pol.SenderEmail+"\n"+pol.SignatureKey]
		out = append(out, SenderTriagePolicyView{
			ID:             pol.ID,
			SenderEmail:    pol.SenderEmail,
			SignatureKey:   pol.SignatureKey,
			SubjectPattern: pol.SubjectPattern,
			BodyCue:        pol.BodyCue,
			Action:         pol.Action,
			IgnoredCount:   c.ignored,
			GhostCount:     c.skippedDraft,
			CreatedAtUtc:   pol.CreatedAtUtc,
			UpdatedAtUtc:   pol.UpdatedAtUtc,
		})
	}
	return out, nil
}

func restorePostLlmIgnoredToSkippedDraftInTx(tx *gorm.DB, senderEmail, signatureKey string) (int64, error) {
	type restoreRow struct {
		EmailID     string `gorm:"column:email_id"`
		FromAddress string `gorm:"column:from_address"`
	}
	var candidates []restoreRow
	if err := tx.Raw(`
		SELECT re.id AS email_id, re.from_address
		FROM raw_emails re
		JOIN email_extractions ee ON ee.email_id = re.id
		WHERE re.status = '`+string(RawEmailStatusNonTransaction)+`'
		  AND ee.triage_signature_key = ?
		  AND ee.triage_state = '`+string(TriageStateIgnored)+`'
		  AND COALESCE(ee.extraction_model, '') != '`+ExtractionModelPolicyIgnore+`'
		  AND `+validTriageDraftSQL,
		signatureKey,
	).Scan(&candidates).Error; err != nil {
		return 0, err
	}

	matchingIDs := make([]string, 0, len(candidates))
	for _, c := range candidates {
		if NormalizeSenderEmail(c.FromAddress) == senderEmail {
			matchingIDs = append(matchingIDs, c.EmailID)
		}
	}
	if len(matchingIDs) == 0 {
		return 0, nil
	}
	res := tx.Model(&db.EmailExtraction{}).Where("email_id IN ?", matchingIDs).Update("triage_state", string(TriageStateSkippedDraft))
	return res.RowsAffected, res.Error
}

func UpdateTriagePolicy(gdb *gorm.DB, id string, input UpdateTriagePolicyInput) (*SenderTriagePolicyView, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, &ValidationError{Message: "Policy ID is required."}
	}
	action := TriagePolicyAction(strings.TrimSpace(input.Action))
	if action != TriagePolicyActionAdmit && action != TriagePolicyActionIgnore {
		return nil, &ValidationError{Message: "action must be 'admit' or 'ignore'."}
	}

	var result SenderTriagePolicyView
	err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		var pol db.SenderTriagePolicy
		if err := tx.Where("id = ?", id).First(&pol).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return &NotFoundError{Message: "Triage policy not found."}
			}
			return err
		}
		var restored int64
		if pol.Action == string(TriagePolicyActionIgnore) && action == TriagePolicyActionAdmit {
			var rErr error
			restored, rErr = restorePostLlmIgnoredToSkippedDraftInTx(tx, pol.SenderEmail, pol.SignatureKey)
			if rErr != nil {
				return rErr
			}
		}
		nowUtc := NowUtcIsoSeconds()
		if err := tx.Model(&db.SenderTriagePolicy{}).Where("id = ?", id).Updates(map[string]any{
			"action":         string(action),
			"updated_at_utc": nowUtc,
		}).Error; err != nil {
			return err
		}
		pol.Action = string(action)
		pol.UpdatedAtUtc = nowUtc
		view, err := buildSenderTriagePolicyView(tx, pol)
		if err != nil {
			return err
		}
		view.RestoredGhostCount = restored
		result = view
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &result, nil
}

func DeleteTriagePolicy(gdb *gorm.DB, id string) (*DeleteTriagePolicyResult, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, &ValidationError{Message: "Policy ID is required."}
	}
	var restored int64
	err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		var pol db.SenderTriagePolicy
		if err := tx.Where("id = ?", id).First(&pol).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return &NotFoundError{Message: "Triage policy not found."}
			}
			return err
		}
		if pol.Action == string(TriagePolicyActionIgnore) {
			var rErr error
			restored, rErr = restorePostLlmIgnoredToSkippedDraftInTx(tx, pol.SenderEmail, pol.SignatureKey)
			if rErr != nil {
				return rErr
			}
		}
		return tx.Where("id = ?", id).Delete(&db.SenderTriagePolicy{}).Error
	})
	if err != nil {
		return nil, err
	}
	return &DeleteTriagePolicyResult{Ok: true, RestoredGhostCount: restored}, nil
}
