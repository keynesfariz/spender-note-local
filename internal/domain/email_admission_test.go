package domain

import (
	"errors"
	"testing"

	"gorm.io/gorm"

	"portspendernote/internal/db"
	"portspendernote/internal/llm"
)

func i64Ptr(v int64) *int64 { return &v }

func seedPendingRawEmail(t *testing.T, gdb *gorm.DB, id string, senderID *string, from, subject, body string) AdmissionEmail {
	t.Helper()
	rec := db.RawEmail{
		ID:             id,
		GmailMessageID: "gm-" + id,
		SenderID:       senderID,
		FromAddress:    from,
		Subject:        subject,
		CleanedText:    body,
		InternalDateMs: 1760000000000,
		ReceivedAtUtc:  "2026-10-10T10:00:00Z",
		Status:         "pending",
	}
	if err := gdb.Create(&rec).Error; err != nil {
		t.Fatalf("seed raw_email %s: %v", id, err)
	}
	return AdmissionEmail{
		ID:            rec.ID,
		SenderID:      rec.SenderID,
		FromAddress:   rec.FromAddress,
		Subject:       rec.Subject,
		CleanedText:   rec.CleanedText,
		ReceivedAtUtc: rec.ReceivedAtUtc,
	}
}

func TestIsBillingStatementEmail_DetectsStatementsWithoutFalsePositives(t *testing.T) {
	idCountry := "ID"
	usCountry := "US"
	cases := []struct {
		name        string
		subject     string
		body        string
		countryCode *string
		want        bool
	}{
		{
			name:        "Mandiri e-Billing statement subject (ID pack)",
			subject:     "e-Billing Statement Kartu Kredit Mandiri",
			body:        "Total Tagihan: Rp 4.828.902 Tanggal Jatuh Tempo: 27 Apr 2026",
			countryCode: &idCountry,
			want:        true,
		},
		{
			name:        "BCA Lembar Tagihan subject (ID pack)",
			subject:     "Lembar Tagihan Kartu Kredit BCA",
			body:        "Total Tagihan Rp 1.250.000 Pembayaran Minimum Rp 125.000",
			countryCode: &idCountry,
			want:        true,
		},
		{
			name:        "English billing statement body cues only (nil country)",
			subject:     "Your April summary is ready",
			body:        "Statement balance: $420.00. Minimum payment: $25.00. Payment due date: May 15, 2026.",
			countryCode: nil,
			want:        true,
		},
		{
			name:        "Indonesian body cues require ID pack",
			subject:     "Ringkasan bulanan Anda",
			body:        "Total Tagihan Rp 2.000.000 Tanggal Jatuh Tempo 20 Mei 2026",
			countryCode: &idCountry,
			want:        true,
		},
		{
			name:        "Indonesian body cues do not trigger under US pack",
			subject:     "Ringkasan bulanan Anda",
			body:        "Total Tagihan Rp 2.000.000 Tanggal Jatuh Tempo 20 Mei 2026",
			countryCode: &usCountry,
			want:        false,
		},
		{
			name:        "Regular card charge receipt is not a statement",
			subject:     "Transaksi Kartu Kredit Berhasil",
			body:        "Pembelian di Kopi Kenangan sebesar Rp 35.000 pada 10 Apr 2026.",
			countryCode: &idCountry,
			want:        false,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := IsBillingStatementEmail(tc.subject, tc.body, tc.countryCode); got != tc.want {
				t.Fatalf("IsBillingStatementEmail(%q, ..., %v) = %v, want %v", tc.subject, tc.countryCode, got, tc.want)
			}
		})
	}
}

func TestScreenPendingEmail_BillingStatementAndPolicyIgnore(t *testing.T) {
	gdb := openDomainTestDB(t)
	idCountry := "ID"
	skippedCalls := 0

	t.Run("billing statement takes precedence over policy:ignore and preserves cursor columns", func(t *testing.T) {
		stmtEmail := seedPendingRawEmail(t, gdb, "em-stmt", nil, "billing@bank.test", "e-Billing Statement Kartu Kredit", "Total Tagihan Rp 1.000.000 Tanggal Jatuh Tempo 27 Apr 2026")
		sig := DeriveEmailTemplateSignature(stmtEmail.FromAddress, stmtEmail.Subject, stmtEmail.CleanedText)
		if err := gdb.Create(&db.SenderTriagePolicy{
			ID:             "pol-stmt",
			SenderEmail:    sig.SenderEmail,
			SignatureKey:   sig.SignatureKey,
			SubjectPattern: sig.SubjectPattern,
			BodyCue:        sig.BodyCue,
			Action:         "ignore",
		}).Error; err != nil {
			t.Fatal(err)
		}

		res, err := ScreenPendingEmail(gdb, stmtEmail, &idCountry, func(tx *gorm.DB) error {
			skippedCalls++
			return nil
		})
		if err != nil {
			t.Fatalf("ScreenPendingEmail(stmt): %v", err)
		}
		if res.NeedsLLM || res.Outcome != OutcomeBillingStatement || skippedCalls != 1 {
			t.Fatalf("unexpected stmt result: %+v skippedCalls=%d", res, skippedCalls)
		}

		var ext db.EmailExtraction
		if err := gdb.Where("email_id = ?", stmtEmail.ID).First(&ext).Error; err != nil {
			t.Fatalf("load extraction: %v", err)
		}
		if ext.ExtractionModel != ExtractionModelBillingStatement || ext.TriageState != nil {
			t.Fatalf("unexpected stmt extraction: model=%q triage=%v", ext.ExtractionModel, ext.TriageState)
		}

		var raw db.RawEmail
		if err := gdb.Where("id = ?", stmtEmail.ID).First(&raw).Error; err != nil {
			t.Fatal(err)
		}
		if raw.Status != "non_transaction" || raw.InternalDateMs != 1760000000000 || raw.GmailMessageID != "gm-em-stmt" {
			t.Fatalf("raw_emails cursor fields altered: %+v", raw)
		}
	})

	t.Run("policy:ignore skips LLM and marks ignored", func(t *testing.T) {
		ignEmail := seedPendingRawEmail(t, gdb, "em-ign", nil, "promo@shop.test", "Flash Sale 50% Off", "Shop now and save big!")
		ignSig := DeriveEmailTemplateSignature(ignEmail.FromAddress, ignEmail.Subject, ignEmail.CleanedText)
		if err := gdb.Create(&db.SenderTriagePolicy{
			ID:             "pol-ign",
			SenderEmail:    ignSig.SenderEmail,
			SignatureKey:   ignSig.SignatureKey,
			SubjectPattern: ignSig.SubjectPattern,
			BodyCue:        ignSig.BodyCue,
			Action:         "ignore",
		}).Error; err != nil {
			t.Fatal(err)
		}

		resIgn, err := ScreenPendingEmail(gdb, ignEmail, &idCountry, func(tx *gorm.DB) error {
			skippedCalls++
			return nil
		})
		if err != nil {
			t.Fatalf("ScreenPendingEmail(ign): %v", err)
		}
		if resIgn.NeedsLLM || resIgn.Outcome != OutcomePolicyIgnored || skippedCalls != 2 {
			t.Fatalf("unexpected ignore result: %+v skippedCalls=%d", resIgn, skippedCalls)
		}

		var extIgn db.EmailExtraction
		if err := gdb.Where("email_id = ?", ignEmail.ID).First(&extIgn).Error; err != nil {
			t.Fatal(err)
		}
		if extIgn.ExtractionModel != ExtractionModelPolicyIgnore || extIgn.TriageState == nil || *extIgn.TriageState != "ignored" {
			t.Fatalf("unexpected ignore extraction: model=%q triage=%v", extIgn.ExtractionModel, extIgn.TriageState)
		}
	})
}

func TestAdmitLLMExtraction_DraftValidityNormalizationAndLivePolicy(t *testing.T) {
	gdb := openDomainTestDB(t)

	t.Run("normalizes currency and falls back to received_at_utc", func(t *testing.T) {
		em1 := seedPendingRawEmail(t, gdb, "em-valid", nil, "alerts@bank.test", "Card purchase", "Spent 50000 at Cafe")
		scr1, err := ScreenPendingEmail(gdb, em1, nil, nil)
		if err != nil || !scr1.NeedsLLM {
			t.Fatalf("screen em1: res=%+v err=%v", scr1, err)
		}

		var adm1 AdmissionResult
		err = db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			var admitErr error
			adm1, admitErr = AdmitLLMExtraction(tx, scr1.Screened, llm.ExtractResult{
				EmailKind:     "card_charge",
				AmountMinor:   50000,
				Currency:      " idr ",
				OccurredAtUtc: "not-a-timestamp",
				MerchantRaw:   "Cafe",
				Category:      "Dining",
				RawJSON:       `{"email_kind":"card_charge"}`,
			}, "test-model")
			return admitErr
		})
		if err != nil || !adm1.Admitted() || adm1.TransactionID == "" {
			t.Fatalf("admit em1: res=%+v err=%v", adm1, err)
		}
		var txRow db.Transaction
		if err := gdb.Where("id = ?", adm1.TransactionID).First(&txRow).Error; err != nil {
			t.Fatal(err)
		}
		if txRow.Currency != "IDR" || txRow.OccurredAtUtc != em1.ReceivedAtUtc {
			t.Fatalf("expected normalized IDR & received_at_utc fallback, got currency=%q occurred=%q", txRow.Currency, txRow.OccurredAtUtc)
		}
	})

	t.Run("malformed currency does not become ghost", func(t *testing.T) {
		em2 := seedPendingRawEmail(t, gdb, "em-badcur", nil, "info@shop.test", "Order update", "Amount 1000")
		scr2, err := ScreenPendingEmail(gdb, em2, nil, nil)
		if err != nil || !scr2.NeedsLLM {
			t.Fatalf("screen em2: %v", err)
		}
		var adm2 AdmissionResult
		err = db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			var admitErr error
			adm2, admitErr = AdmitLLMExtraction(tx, scr2.Screened, llm.ExtractResult{
				EmailKind:   "non_transaction",
				AmountMinor: 1000,
				Currency:    "US",
				RawJSON:     `{"email_kind":"non_transaction"}`,
			}, "test-model")
			return admitErr
		})
		if err != nil || adm2.Outcome != OutcomeNonTransaction {
			t.Fatalf("expected OutcomeNonTransaction for malformed currency, got res=%+v err=%v", adm2, err)
		}
		var ext2 db.EmailExtraction
		if err := gdb.Where("email_id = ?", em2.ID).First(&ext2).Error; err != nil {
			t.Fatal(err)
		}
		if ext2.TriageState != nil {
			t.Fatalf("expected nil triage_state for malformed currency, got %q", *ext2.TriageState)
		}
	})

	t.Run("valid 3-char currency becomes ghost with uppercase currency", func(t *testing.T) {
		em3 := seedPendingRawEmail(t, gdb, "em-ghost", nil, "info@shop.test", "Receipt maybe", "Total usd 12.00")
		scr3, err := ScreenPendingEmail(gdb, em3, nil, nil)
		if err != nil || !scr3.NeedsLLM {
			t.Fatalf("screen em3: %v", err)
		}
		var adm3 AdmissionResult
		err = db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			var admitErr error
			adm3, admitErr = AdmitLLMExtraction(tx, scr3.Screened, llm.ExtractResult{
				EmailKind:   "non_transaction",
				AmountMinor: 1200,
				Currency:    " usd ",
				RawJSON:     `{"email_kind":"non_transaction"}`,
			}, "test-model")
			return admitErr
		})
		if err != nil || adm3.Outcome != OutcomeGhost {
			t.Fatalf("expected OutcomeGhost, got res=%+v err=%v", adm3, err)
		}
		var ext3 db.EmailExtraction
		if err := gdb.Where("email_id = ?", em3.ID).First(&ext3).Error; err != nil {
			t.Fatal(err)
		}
		if ext3.TriageState == nil || *ext3.TriageState != "ghost" || ext3.Currency == nil || *ext3.Currency != "USD" {
			t.Fatalf("unexpected ghost extraction: %+v", ext3)
		}
	})
}

func TestAdmitLLMExtraction_ProvisionalAccountFailureRollsBackSavepointAndSavesUnassigned(t *testing.T) {
	gdb := openDomainTestDB(t)

	if err := gdb.Exec(`
		CREATE TRIGGER fail_account_identifiers_insert
		BEFORE INSERT ON account_identifiers
		BEGIN
			SELECT RAISE(ABORT, 'simulated identifier failure');
		END;
	`).Error; err != nil {
		t.Fatalf("create trigger: %v", err)
	}

	em := seedPendingRawEmail(t, gdb, "em-prov-fail", nil, "alerts@bank.test", "Card charge", "Spent 25000")
	scr, err := ScreenPendingEmail(gdb, em, nil, nil)
	if err != nil || !scr.NeedsLLM {
		t.Fatalf("screen: %v", err)
	}

	var adm AdmissionResult
	err = db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
		var admitErr error
		adm, admitErr = AdmitLLMExtraction(tx, scr.Screened, llm.ExtractResult{
			EmailKind:        "card_charge",
			AmountMinor:      25000,
			Currency:         "IDR",
			OccurredAtUtc:    "2026-10-10T10:00:00Z",
			MerchantRaw:      "Coffee",
			Category:         "Dining",
			BankAccountHint:  strPtr("BCA 1234"),
			AccountTypeGuess: strPtr("credit_card"),
			RawJSON:          `{}`,
		}, "test-model")
		return admitErr
	})
	if err != nil {
		t.Fatalf("expected provisional error to be swallowed, got err: %v", err)
	}
	if !adm.Admitted() || adm.TransactionID == "" || adm.CreatedProvisional != nil {
		t.Fatalf("unexpected admission result: %+v", adm)
	}

	var txRow db.Transaction
	if err := gdb.Where("id = ?", adm.TransactionID).First(&txRow).Error; err != nil {
		t.Fatalf("load tx: %v", err)
	}
	if txRow.AccountID != nil {
		t.Fatalf("expected unassigned transaction, got account_id=%q", *txRow.AccountID)
	}

	var acctCount int64
	if err := gdb.Model(&db.Account{}).Count(&acctCount).Error; err != nil {
		t.Fatal(err)
	}
	if acctCount != 0 {
		t.Fatalf("expected 0 orphan accounts after savepoint rollback, got %d", acctCount)
	}
}

func TestPromoteStoredDraft_ValidationAndEmailKindPreservation(t *testing.T) {
	gdb := openDomainTestDB(t)
	em := seedPendingRawEmail(t, gdb, "em-stored", nil, "info@shop.test", "Order", "Total 50000")

	t.Run("missing email_extractions returns ConflictError", func(t *testing.T) {
		err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			_, err := PromoteStoredDraft(tx, StoredAdmissionDraft{
				Email:       em,
				EmailKind:   "non_transaction",
				AmountMinor: i64Ptr(50000),
				Currency:    strPtr("IDR"),
			}, "")
			return err
		})
		var conflictErr *ConflictError
		if !errors.As(err, &conflictErr) {
			t.Fatalf("expected ConflictError for missing extraction, got %v", err)
		}
	})

	t.Run("nil draft returns ConflictError", func(t *testing.T) {
		err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			_, err := PromoteStoredDraft(tx, StoredAdmissionDraft{
				Email:     em,
				EmailKind: "non_transaction",
			}, "")
			return err
		})
		var conflictErr *ConflictError
		if !errors.As(err, &conflictErr) {
			t.Fatalf("expected ConflictError for nil draft, got %v", err)
		}
	})

	t.Run("valid stored draft preserves email_kind and marks promoted", func(t *testing.T) {
		ghost := "ghost"
		if err := db.ReplaceEmailExtraction(gdb, db.EmailExtraction{
			ID:              "ext-stored",
			EmailID:         em.ID,
			EmailKind:       "non_transaction",
			AmountMinor:     i64Ptr(50000),
			Currency:        strPtr("idr"),
			ExtractionModel: "test-model",
			RawLlmJSON:      `{}`,
			TriageState:     &ghost,
		}); err != nil {
			t.Fatal(err)
		}

		var res AdmissionResult
		err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			var pErr error
			res, pErr = PromoteStoredDraft(tx, StoredAdmissionDraft{
				Email:       em,
				EmailKind:   "non_transaction",
				AmountMinor: i64Ptr(50000),
				Currency:    strPtr("idr"),
			}, "")
			return pErr
		})
		if err != nil || !res.Admitted() || res.TransactionID == "" {
			t.Fatalf("PromoteStoredDraft: res=%+v err=%v", res, err)
		}

		var ext db.EmailExtraction
		if err := gdb.Where("email_id = ?", em.ID).First(&ext).Error; err != nil {
			t.Fatal(err)
		}
		if ext.EmailKind != "non_transaction" || ext.TriageState == nil || *ext.TriageState != "promoted" {
			t.Fatalf("expected email_kind preserved & triage_state=promoted, got kind=%q triage=%v", ext.EmailKind, ext.TriageState)
		}
	})
}

func TestPromoteExtractedEmail_OverridesNonTransactionAndValidatesDraft(t *testing.T) {
	gdb := openDomainTestDB(t)
	em := seedPendingRawEmail(t, gdb, "em-prom-llm", nil, "info@shop.test", "Notice", "Paid 15000")

	t.Run("invalid draft returns UnprocessableError", func(t *testing.T) {
		err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			_, err := PromoteExtractedEmail(tx, em, llm.ExtractResult{
				EmailKind:   "non_transaction",
				AmountMinor: 0,
				Currency:    "IDR",
			}, "test-model", "")
			return err
		})
		var unproc *UnprocessableError
		if !errors.As(err, &unproc) {
			t.Fatalf("expected UnprocessableError, got %v", err)
		}
	})

	t.Run("valid draft with non_transaction classification admits", func(t *testing.T) {
		var res AdmissionResult
		err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			var pErr error
			res, pErr = PromoteExtractedEmail(tx, em, llm.ExtractResult{
				EmailKind:   "non_transaction",
				AmountMinor: 15000,
				Currency:    "idr",
				MerchantRaw: "Shop",
				RawJSON:     `{}`,
			}, "test-model", "")
			return pErr
		})
		if err != nil || !res.Admitted() || res.TransactionID == "" {
			t.Fatalf("PromoteExtractedEmail: res=%+v err=%v", res, err)
		}
	})
}

func TestMarkEmailAsStatement_IdempotentWithoutExistingExtractionRow(t *testing.T) {
	gdb := openDomainTestDB(t)
	em := seedPendingRawEmail(t, gdb, "em-user-stmt", nil, "bank@bank.test", "Statement", "Monthly summary")

	for range 2 {
		err := db.RunImmediateTx(gdb, func(tx *gorm.DB) error {
			return MarkEmailAsStatement(tx, em.ID)
		})
		if err != nil {
			t.Fatalf("MarkEmailAsStatement: %v", err)
		}
	}

	states, err := LoadEmailAdmissionStates(gdb, []string{em.ID, em.ID})
	if err != nil {
		t.Fatalf("LoadEmailAdmissionStates: %v", err)
	}
	if len(states) != 1 || !states[0].IsStatement() || states[0].Status != "non_transaction" {
		t.Fatalf("unexpected statement state: %+v", states)
	}
}

func TestPaymentRecoveryPredicateSplit(t *testing.T) {
	gdb := openDomainTestDB(t)
	emGhost := seedPendingRawEmail(t, gdb, "em-rec-ghost", nil, "a@bank.test", "Ghost", "Ghost body text")
	emDraftless := seedPendingRawEmail(t, gdb, "em-rec-empty", nil, "a@bank.test", "Draftless", "Draftless body text")

	if err := gdb.Model(&db.RawEmail{}).Where("id IN ?", []string{emGhost.ID, emDraftless.ID}).Update("status", "non_transaction").Error; err != nil {
		t.Fatal(err)
	}
	ghost := "ghost"
	if err := db.ReplaceEmailExtraction(gdb, db.EmailExtraction{
		ID:              "ext-rec-ghost",
		EmailID:         emGhost.ID,
		EmailKind:       "non_transaction",
		AmountMinor:     i64Ptr(10000),
		Currency:        strPtr("IDR"),
		ExtractionModel: "test-model",
		RawLlmJSON:      `{}`,
		TriageState:     &ghost,
	}); err != nil {
		t.Fatal(err)
	}
	if err := db.ReplaceEmailExtraction(gdb, db.EmailExtraction{
		ID:              "ext-rec-empty",
		EmailID:         emDraftless.ID,
		EmailKind:       "non_transaction",
		ExtractionModel: "test-model",
		RawLlmJSON:      `{}`,
	}); err != nil {
		t.Fatal(err)
	}

	listed, err := ListSkippedPaymentEmails(gdb, 1, 25)
	if err != nil {
		t.Fatalf("ListSkippedPaymentEmails: %v", err)
	}
	if listed.TotalCount != 1 || len(listed.Items) != 1 || listed.Items[0].EmailID != emDraftless.ID {
		t.Fatalf("expected only draftless email in ListSkippedPaymentEmails, got %+v", listed)
	}

	if body, err := GetSkippedPaymentEmailBody(gdb, emGhost.ID); err != nil || body != "Ghost body text" {
		t.Fatalf("GetSkippedPaymentEmailBody(ghost): body=%q err=%v", body, err)
	}
	if body, err := GetSkippedPaymentEmailBody(gdb, emDraftless.ID); err != nil || body != "Draftless body text" {
		t.Fatalf("GetSkippedPaymentEmailBody(draftless): body=%q err=%v", body, err)
	}
}
