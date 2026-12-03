package domain

import (
	"testing"

	"gorm.io/gorm"

	"portspendernote/internal/db"
)

func openDomainTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatalf("open in-memory db: %v", err)
	}
	tz := "Asia/Jakarta"
	cur := "IDR"
	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Updates(map[string]any{
		"country_code": "ID",
		"timezone":     tz,
		"currency":     cur,
	}).Error; err != nil {
		t.Fatalf("configure app_settings: %v", err)
	}
	return gdb
}

func seedTestEmail(t *testing.T, gdb *gorm.DB, id string, internalDateMs int64, receivedAtUtc string) {
	t.Helper()
	if err := gdb.Create(&db.RawEmail{
		ID:             id,
		GmailMessageID: "gmail-" + id,
		FromAddress:    "alerts@bank.test",
		Subject:        "Transaction alert " + id,
		CleanedText:    "Paid merchant",
		InternalDateMs: internalDateMs,
		ReceivedAtUtc:  receivedAtUtc,
		Status:         "extracted",
	}).Error; err != nil {
		t.Fatalf("seed raw_email %s: %v", id, err)
	}
}

func seedTestAccount(t *testing.T, gdb *gorm.DB, id, name, currency string) string {
	t.Helper()
	if err := gdb.Create(&db.Account{
		ID:                    id,
		Name:                  name,
		Type:                  "credit_card",
		Currency:              currency,
		InitialBalanceAsOfUtc: "2026-01-01T00:00:00Z",
		Status:                "confirmed",
		CreatedAtUtc:          "2026-01-01T00:00:00Z",
	}).Error; err != nil {
		t.Fatalf("seed account %s: %v", id, err)
	}
	return id
}

func TestSaveExtractedTransaction_NoAutoDedupAndStartsUnreviewed(t *testing.T) {
	gdb := openDomainTestDB(t)
	acctID := seedTestAccount(t, gdb, "acct-1", "BCA Card", "IDR")
	seedTestEmail(t, gdb, "email-1", 1795251000000, "2026-11-21T08:50:00Z")
	seedTestEmail(t, gdb, "email-2", 1795251005000, "2026-11-21T08:50:05Z")

	ref := "REF-123"
	tx1ID, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID:           "email-1",
		EmailKind:         "card_charge",
		AmountMinor:       50000,
		Currency:          "IDR",
		OccurredAtUtc:     "2026-11-21T08:50:00Z",
		MerchantRaw:       "GrabFood",
		Category:          "Food",
		ReferenceCode:     &ref,
		ResolvedAccountID: &acctID,
	})
	if err != nil {
		t.Fatalf("SaveExtractedTransaction 1: %v", err)
	}

	tx2ID, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID:           "email-2",
		EmailKind:         "receipt",
		AmountMinor:       50000,
		Currency:          "IDR",
		OccurredAtUtc:     "2026-11-21T08:50:05Z",
		MerchantRaw:       "GrabFood",
		Category:          "Food",
		ReferenceCode:     &ref,
		ResolvedAccountID: &acctID,
	})
	if err != nil {
		t.Fatalf("SaveExtractedTransaction 2: %v", err)
	}

	if tx1ID == tx2ID {
		t.Fatalf("expected two distinct transactions with auto-dedup removed, got identical ID %s", tx1ID)
	}

	var txs []db.Transaction
	if err := gdb.Find(&txs).Error; err != nil {
		t.Fatalf("list transactions: %v", err)
	}
	if len(txs) != 2 {
		t.Fatalf("expected 2 transactions, got %d", len(txs))
	}
	for _, tx := range txs {
		if tx.Reviewed != 0 {
			t.Fatalf("expected newly synced transaction %s to have reviewed=0, got %d", tx.ID, tx.Reviewed)
		}
	}
}

func TestSplitTransactionSource_DetachedTransactionStartsUnreviewedAndPreservesParentTags(t *testing.T) {
	gdb := openDomainTestDB(t)
	acctID := seedTestAccount(t, gdb, "acct-1", "BCA Card", "IDR")
	seedTestEmail(t, gdb, "email-s1", 1795251000000, "2026-11-21T08:50:00Z")
	seedTestEmail(t, gdb, "email-s2", 1795251060000, "2026-11-21T08:51:00Z")

	tag1, err := CreateTag(gdb, CreateTagInput{Name: "Japan"})
	if err != nil {
		t.Fatalf("create tag1: %v", err)
	}
	tag2, err := CreateTag(gdb, CreateTagInput{Name: "Reimbursable"})
	if err != nil {
		t.Fatalf("create tag2: %v", err)
	}

	txID, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID:           "email-s1",
		EmailKind:         "card_charge",
		AmountMinor:       50000,
		Currency:          "IDR",
		OccurredAtUtc:     "2026-11-21T08:50:00Z",
		MerchantRaw:       "GrabFood",
		Category:          "Food",
		ResolvedAccountID: &acctID,
	})
	if err != nil {
		t.Fatalf("save first email: %v", err)
	}
	if _, err := UpdateTransaction(gdb, txID, UpdateTransactionInput{
		HasTagIDs: true,
		TagIDs:    []string{tag1.ID, tag2.ID},
	}); err != nil {
		t.Fatalf("tag parent tx: %v", err)
	}
	if err := gdb.Exec(`
		INSERT INTO email_extractions (id, email_id, email_kind, amount_minor, currency, occurred_at_utc, merchant_raw, category, extraction_model, raw_llm_json)
		VALUES ('ext-s2', 'email-s2', 'receipt', 10000, 'IDR', '2026-11-21T08:51:00Z', 'GrabFood Tip', 'Food', 'sync', '{}')
	`).Error; err != nil {
		t.Fatalf("insert extraction 2: %v", err)
	}
	if err := gdb.Create(&db.TransactionSource{
		ID:            "src-s2",
		TransactionID: txID,
		EmailID:       "email-s2",
		Role:          "receipt",
		MatchScore:    1.0,
		MatchState:    "confirmed",
	}).Error; err != nil {
		t.Fatalf("attach second source: %v", err)
	}

	splitTxID, err := SplitTransactionSource(gdb, txID, "email-s2")
	if err != nil {
		t.Fatalf("SplitTransactionSource: %v", err)
	}

	parentDetail, err := GetTransactionInspector(gdb, txID, nil)
	if err != nil {
		t.Fatalf("load parent detail: %v", err)
	}
	splitDetail, err := GetTransactionInspector(gdb, splitTxID, nil)
	if err != nil {
		t.Fatalf("load split detail: %v", err)
	}
	if splitDetail.Transaction.Reviewed != 0 {
		t.Fatalf("expected split transaction to start with reviewed=0, got %d", splitDetail.Transaction.Reviewed)
	}
	if splitDetail.Transaction.AmountMinor != 10000 {
		t.Fatalf("expected split transaction amount 10000, got %d", splitDetail.Transaction.AmountMinor)
	}
	if len(parentDetail.Transaction.Tags) != 2 {
		t.Fatalf("expected parent to keep 2 tags, got %+v", parentDetail.Transaction.Tags)
	}
	if len(splitDetail.Transaction.Tags) != 2 || splitDetail.Transaction.Tags[0].Name != "Japan" || splitDetail.Transaction.Tags[1].Name != "Reimbursable" {
		t.Fatalf("expected split tx to inherit parent tags [Japan, Reimbursable], got %+v", splitDetail.Transaction.Tags)
	}
}

func TestRecomputeTransactionFromSources_PreservesUserEditedRemarkAndUsesSubjectFallback(t *testing.T) {
	gdb := openDomainTestDB(t)
	acctID := seedTestAccount(t, gdb, "acct-1", "BCA", "IDR")
	seedTestEmail(t, gdb, "e-subj", 1795251000000, "2026-11-21T08:50:00Z")
	if err := gdb.Model(&db.RawEmail{}).Where("id = ?", "e-subj").Update("subject", "Transfer to Savings").Error; err != nil {
		t.Fatal(err)
	}

	txID, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID: "e-subj", EmailKind: "receipt", AmountMinor: 15000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T08:50:00Z", MerchantRaw: "", Category: "Other", ResolvedAccountID: &acctID,
	})
	if err != nil {
		t.Fatalf("SaveExtractedTransaction: %v", err)
	}
	var saved db.Transaction
	if err := gdb.First(&saved, "id = ?", txID).Error; err != nil {
		t.Fatal(err)
	}
	if saved.Remark != "Transfer to Savings" {
		t.Fatalf("expected subject fallback remark %q, got %q", "Transfer to Savings", saved.Remark)
	}

	// Clearing merchant_raw and setting remark_user_edited = 0 uses subject fallback on recompute.
	seedTestEmail(t, gdb, "e-two", 1795251010000, "2026-11-21T08:51:00Z")
	if err := gdb.Model(&db.RawEmail{}).Where("id = ?", "e-two").Update("subject", "Email Two Subject").Error; err != nil {
		t.Fatal(err)
	}
	txTwo, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID: "e-two", EmailKind: "receipt", AmountMinor: 25000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T08:51:00Z", MerchantRaw: "Vendor Two", Category: "Food", ResolvedAccountID: &acctID,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := gdb.Model(&db.EmailExtraction{}).Where("email_id = ?", "e-two").Update("merchant_raw", nil).Error; err != nil {
		t.Fatal(err)
	}
	if err := RecomputeTransactionFromSources(gdb, txTwo, NowUtcIsoSeconds()); err != nil {
		t.Fatalf("recompute subject fallback: %v", err)
	}
	var reloaded db.Transaction
	if err := gdb.First(&reloaded, "id = ?", txTwo).Error; err != nil {
		t.Fatal(err)
	}
	if reloaded.Remark != "Email Two Subject" {
		t.Fatalf("expected subject fallback on recompute with remark_user_edited=0, got %q", reloaded.Remark)
	}

	// Editing remark sets remark_user_edited = 1, and resetting manual_override = 0 proves
	// RecomputeTransactionFromSources updates financial fields while preserving user-edited remark.
	customRemark := "My Edited Dinner"
	if _, err := UpdateTransaction(gdb, txTwo, UpdateTransactionInput{Remark: &customRemark}); err != nil {
		t.Fatal(err)
	}
	if err := gdb.Model(&db.Transaction{}).Where("id = ?", txTwo).Update("manual_override", 0).Error; err != nil {
		t.Fatal(err)
	}
	newMerchantRaw := "Different Vendor"
	if err := gdb.Model(&db.EmailExtraction{}).Where("email_id = ?", "e-two").Updates(map[string]any{
		"merchant_raw": &newMerchantRaw,
		"amount_minor": 30000,
	}).Error; err != nil {
		t.Fatal(err)
	}
	if err := RecomputeTransactionFromSources(gdb, txTwo, NowUtcIsoSeconds()); err != nil {
		t.Fatalf("recompute user-edited: %v", err)
	}
	var afterRecompute db.Transaction
	if err := gdb.First(&afterRecompute, "id = ?", txTwo).Error; err != nil {
		t.Fatal(err)
	}
	if afterRecompute.AmountMinor != 30000 || afterRecompute.Remark != customRemark || !afterRecompute.RemarkUserEdited {
		t.Fatalf("expected recompute to update amount to 30000 while preserving remark %q, got amount=%d remark=%q edited=%v",
			customRemark, afterRecompute.AmountMinor, afterRecompute.Remark, afterRecompute.RemarkUserEdited)
	}

	// Blank merchant_raw and blank subject fall back to "Unknown".
	seedTestEmail(t, gdb, "e-blank", 1795251020000, "2026-11-21T08:52:00Z")
	if err := gdb.Model(&db.RawEmail{}).Where("id = ?", "e-blank").Update("subject", "   ").Error; err != nil {
		t.Fatal(err)
	}
	txBlank, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID: "e-blank", EmailKind: "receipt", AmountMinor: 12000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T08:52:00Z", MerchantRaw: "   ", Category: "Other", ResolvedAccountID: &acctID,
	})
	if err != nil {
		t.Fatal(err)
	}
	var blankRow db.Transaction
	if err := gdb.First(&blankRow, "id = ?", txBlank).Error; err != nil {
		t.Fatal(err)
	}
	if blankRow.Remark != "Unknown" {
		t.Fatalf("expected Unknown fallback when merchant_raw and subject are blank, got %q", blankRow.Remark)
	}
}
