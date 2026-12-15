package domain

import (
	"errors"
	"testing"

	"cashnote/internal/db"
)

func TestCategories_ProtectsSystemOtherCategory(t *testing.T) {
	gdb := openDomainTestDB(t)

	cats, err := ListCategories(gdb)
	if err != nil {
		t.Fatalf("ListCategories: %v", err)
	}
	var otherID string
	for _, c := range cats {
		if c.Name == DefaultCategory {
			otherID = c.ID
			if c.IsSystem != 1 || c.Icon != "Ellipsis" {
				t.Fatalf("expected system 'Other' with Ellipsis icon, got %+v", c)
			}
		}
	}
	if otherID == "" {
		t.Fatalf("expected seeded 'Other' category")
	}

	newName := "Misc"
	newIcon := "Tag"
	if _, err := UpdateCategory(gdb, otherID, UpdateCategoryInput{Name: &newName, Icon: &newIcon}); err == nil {
		t.Fatalf("expected updating system 'Other' category to fail")
	}
	if err := DeleteCategory(gdb, otherID, "Housing"); err == nil {
		t.Fatalf("expected deleting system 'Other' category to fail")
	}

	reloaded, err := ListCategories(gdb)
	if err != nil {
		t.Fatalf("reload categories: %v", err)
	}
	found := false
	for _, c := range reloaded {
		if c.ID == otherID && c.Name == "Other" && c.Icon == "Ellipsis" && c.IsSystem == 1 {
			found = true
		}
	}
	if !found {
		t.Fatalf("expected system 'Other' category to remain untouched")
	}
}

func TestCategories_CreateUpdateCaseInsensitiveUniquenessAndRenamePropagation(t *testing.T) {
	gdb := openDomainTestDB(t)

	if _, err := CreateCategory(gdb, CreateCategoryInput{Name: "   ", Icon: "Coffee"}); err == nil {
		t.Fatalf("expected blank category name to be rejected")
	}
	if _, err := CreateCategory(gdb, CreateCategoryInput{Name: " dining out ", Icon: "Utensils"}); err == nil {
		t.Fatalf("expected case-insensitive duplicate category name to be rejected")
	}

	created, err := CreateCategory(gdb, CreateCategoryInput{Name: "  Coffee & Tea  ", Icon: "Coffee"})
	if err != nil {
		t.Fatalf("CreateCategory: %v", err)
	}
	if created.Name != "Coffee & Tea" || created.Icon != "Coffee" || created.IsSystem != 0 {
		t.Fatalf("unexpected created category: %+v", created)
	}

	seedTestEmail(t, gdb, "email-cat-1", 1795251000000, "2026-11-21T08:50:00Z")
	txID, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID:       "email-cat-1",
		EmailKind:     "receipt",
		AmountMinor:   25000,
		Currency:      "IDR",
		OccurredAtUtc: "2026-11-21T08:50:00Z",
		MerchantRaw:   "Kopi Kenangan",
		Category:      " coffee & tea ",
	})
	if err != nil {
		t.Fatalf("SaveExtractedTransaction: %v", err)
	}

	dupName := "housing"
	if _, err := UpdateCategory(gdb, created.ID, UpdateCategoryInput{Name: &dupName}); err == nil {
		t.Fatalf("expected duplicate rename to fail")
	}

	renamed := "Cafe & Drinks"
	newIcon := "Wine"
	updated, err := UpdateCategory(gdb, created.ID, UpdateCategoryInput{Name: &renamed, Icon: &newIcon})
	if err != nil {
		t.Fatalf("UpdateCategory: %v", err)
	}
	if updated.Name != "Cafe & Drinks" || updated.Icon != "Wine" || updated.TransactionCount != 1 {
		t.Fatalf("unexpected updated category: %+v", updated)
	}

	var tx db.Transaction
	if err := gdb.First(&tx, "id = ?", txID).Error; err != nil {
		t.Fatalf("load tx: %v", err)
	}
	if tx.CategoryID != created.ID {
		t.Fatalf("expected transaction to keep category ID %q, got %q", created.ID, tx.CategoryID)
	}
	item, err := GetTransactionInspector(gdb, txID, nil)
	if err != nil || item.Transaction.Category != renamed {
		t.Fatalf("expected transaction to show renamed category %q, got %+v, %v", renamed, item, err)
	}

	var ext db.EmailExtraction
	if err := gdb.First(&ext, "email_id = ?", "email-cat-1").Error; err != nil {
		t.Fatalf("load extraction: %v", err)
	}
	if ext.Category == nil || *ext.Category != "Cafe & Drinks" {
		t.Fatalf("expected email_extraction category updated to 'Cafe & Drinks', got %v", ext.Category)
	}
}

func TestCategories_DeleteReassignsTransactionsAndExtractions(t *testing.T) {
	gdb := openDomainTestDB(t)

	catA, err := CreateCategory(gdb, CreateCategoryInput{Name: "Pets", Icon: "PawPrint"})
	if err != nil {
		t.Fatalf("create Pets: %v", err)
	}
	catB, err := CreateCategory(gdb, CreateCategoryInput{Name: "Hobbies", Icon: "Gamepad2"})
	if err != nil {
		t.Fatalf("create Hobbies: %v", err)
	}

	seedTestEmail(t, gdb, "email-del-1", 1795251000000, "2026-11-21T08:50:00Z")
	tx1, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID: "email-del-1", EmailKind: "receipt", AmountMinor: 10000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T08:50:00Z", MerchantRaw: "Pet Store", Category: "Pets",
	})
	if err != nil {
		t.Fatalf("save tx1: %v", err)
	}
	tx2, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 20000, OccurredAtUtc: "2026-11-21T09:00:00Z", Remark: "Board Games", Category: &catB.Name,
	})
	if err != nil {
		t.Fatalf("create tx2: %v", err)
	}

	if err := DeleteCategory(gdb, catA.ID, "NonExistent"); err == nil {
		t.Fatalf("expected DeleteCategory to reject nonexistent replacement category")
	}
	if err := DeleteCategory(gdb, catA.ID, catA.Name); err == nil {
		t.Fatalf("expected DeleteCategory to reject self as replacement category")
	}

	if err := DeleteCategory(gdb, catA.ID, ""); err != nil {
		t.Fatalf("DeleteCategory default replacement: %v", err)
	}
	var gotTx1 db.Transaction
	if err := gdb.First(&gotTx1, "id = ?", tx1).Error; err != nil {
		t.Fatalf("load tx1: %v", err)
	}
	if gotTx1.CategoryID != "cat-other" {
		t.Fatalf("expected tx1 reassigned to 'Other', got %q", gotTx1.CategoryID)
	}
	var gotExt1 db.EmailExtraction
	if err := gdb.First(&gotExt1, "email_id = ?", "email-del-1").Error; err != nil {
		t.Fatalf("load ext1: %v", err)
	}
	if gotExt1.Category == nil || *gotExt1.Category != "Other" {
		t.Fatalf("expected extraction reassigned to 'Other', got %v", gotExt1.Category)
	}

	if err := DeleteCategory(gdb, catB.ID, "Shopping"); err != nil {
		t.Fatalf("DeleteCategory explicit replacement: %v", err)
	}
	var gotTx2 db.Transaction
	if err := gdb.First(&gotTx2, "id = ?", tx2.ID).Error; err != nil {
		t.Fatalf("load tx2: %v", err)
	}
	if gotTx2.CategoryID != "cat-shopping" {
		t.Fatalf("expected tx2 reassigned to 'Shopping', got %q", gotTx2.CategoryID)
	}
}

func TestTags_CRUDCaseInsensitiveUniquenessAndCascadeDelete(t *testing.T) {
	gdb := openDomainTestDB(t)

	if _, err := CreateTag(gdb, CreateTagInput{Name: "   "}); err == nil {
		t.Fatalf("expected blank tag name to fail")
	}

	tag, err := CreateTag(gdb, CreateTagInput{Name: "  Work Trip  "})
	if err != nil {
		t.Fatalf("CreateTag: %v", err)
	}
	if tag.Name != "Work Trip" {
		t.Fatalf("expected trimmed tag name 'Work Trip', got %q", tag.Name)
	}
	if _, err := CreateTag(gdb, CreateTagInput{Name: "work trip"}); err == nil {
		t.Fatalf("expected case-insensitive duplicate tag to fail")
	}

	otherTag, err := CreateTag(gdb, CreateTagInput{Name: "Reimbursable"})
	if err != nil {
		t.Fatalf("CreateTag other: %v", err)
	}
	if _, err := UpdateTag(gdb, otherTag.ID, UpdateTagInput{Name: "WORK TRIP"}); err == nil {
		t.Fatalf("expected duplicate tag rename to fail")
	}

	tx, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor:   50000,
		OccurredAtUtc: "2026-11-21T10:00:00Z",
		Remark:        "Flight",
	})
	if err != nil {
		t.Fatalf("create tx: %v", err)
	}
	if err := gdb.Create(&db.TransactionTag{
		TransactionID: tx.ID,
		TagID:         tag.ID,
		CreatedAtUtc:  NowUtcIsoSeconds(),
	}).Error; err != nil {
		t.Fatalf("attach tag: %v", err)
	}

	renamed, err := UpdateTag(gdb, tag.ID, UpdateTagInput{Name: "Japan Trip"})
	if err != nil {
		t.Fatalf("UpdateTag: %v", err)
	}
	if renamed.Name != "Japan Trip" || renamed.TransactionCount != 1 {
		t.Fatalf("unexpected renamed tag summary: %+v", renamed)
	}

	if err := DeleteTag(gdb, tag.ID); err != nil {
		t.Fatalf("DeleteTag: %v", err)
	}
	var linkCnt int64
	gdb.Model(&db.TransactionTag{}).Where("tag_id = ?", tag.ID).Count(&linkCnt)
	if linkCnt != 0 {
		t.Fatalf("expected transaction_tags rows removed on tag delete, got %d", linkCnt)
	}
	var txCnt int64
	gdb.Model(&db.Transaction{}).Where("id = ?", tx.ID).Count(&txCnt)
	if txCnt != 1 {
		t.Fatalf("expected transaction to survive tag deletion, got count=%d", txCnt)
	}
}

func requireValidationError(t *testing.T, err error) {
	t.Helper()
	var target *ValidationError
	if !errors.As(err, &target) {
		t.Fatalf("expected ValidationError, got %v", err)
	}
}

func requireNotFoundError(t *testing.T, err error) {
	t.Helper()
	var target *NotFoundError
	if !errors.As(err, &target) {
		t.Fatalf("expected NotFoundError, got %v", err)
	}
}

func TestCategories_DeleteBulkReassignsTransactionsAndExtractions(t *testing.T) {
	gdb := openDomainTestDB(t)

	coffee, err := CreateCategory(gdb, CreateCategoryInput{Name: "Coffee", Icon: "Coffee"})
	if err != nil {
		t.Fatalf("create Coffee: %v", err)
	}
	snacks, err := CreateCategory(gdb, CreateCategoryInput{Name: "Snacks", Icon: "Cookie"})
	if err != nil {
		t.Fatalf("create Snacks: %v", err)
	}

	seedTestEmail(t, gdb, "email-bulk-1", 1795251000000, "2026-11-21T08:50:00Z")
	seedTestEmail(t, gdb, "email-bulk-2", 1795251001000, "2026-11-21T08:51:00Z")
	seedTestEmail(t, gdb, "email-bulk-3", 1795251002000, "2026-11-21T08:52:00Z")
	tx1, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID: "email-bulk-1", EmailKind: "receipt", AmountMinor: 10000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T08:50:00Z", MerchantRaw: "Coffee Shop", Category: "Coffee",
	})
	if err != nil {
		t.Fatalf("save tx1: %v", err)
	}
	tx2, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID: "email-bulk-2", EmailKind: "receipt", AmountMinor: 20000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T08:51:00Z", MerchantRaw: "Bakery", Category: "Coffee",
	})
	if err != nil {
		t.Fatalf("save tx2: %v", err)
	}
	tx3, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 30000, OccurredAtUtc: "2026-11-21T09:00:00Z", Remark: "Groceries", Category: &snacks.Name,
	})
	if err != nil {
		t.Fatalf("save tx3: %v", err)
	}
	tx4, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID: "email-bulk-3", EmailKind: "receipt", AmountMinor: 40000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T08:52:00Z", MerchantRaw: "Bakery", Category: "Snacks",
	})
	if err != nil {
		t.Fatalf("save tx4: %v", err)
	}

	oldUpdated := "2026-01-01T00:00:00Z"
	if err := gdb.Model(&db.Transaction{}).Where("id = ?", tx1).
		Update("updated_at_utc", oldUpdated).Error; err != nil {
		t.Fatalf("age tx1: %v", err)
	}

	deleted, err := DeleteCategories(gdb, []string{coffee.ID, snacks.ID, coffee.ID}, "Food")
	if err != nil {
		t.Fatalf("DeleteCategories: %v", err)
	}
	if deleted != 2 {
		t.Fatalf("expected deletedCount 2 (deduped), got %d", deleted)
	}

	for _, txID := range []string{tx1, tx2, tx3.ID, tx4} {
		var got db.Transaction
		if err := gdb.First(&got, "id = ?", txID).Error; err != nil {
			t.Fatalf("load tx %s: %v", txID, err)
		}
		if got.CategoryID != "cat-food" {
			t.Fatalf("expected tx %s reassigned to Food, got %q", txID, got.CategoryID)
		}
	}
	var gotTx1 db.Transaction
	if err := gdb.First(&gotTx1, "id = ?", tx1).Error; err != nil {
		t.Fatalf("reload tx1: %v", err)
	}
	if gotTx1.UpdatedAtUtc == oldUpdated {
		t.Fatalf("expected updated_at_utc refreshed on reassignment")
	}
	for _, emailID := range []string{"email-bulk-1", "email-bulk-2", "email-bulk-3"} {
		var ext db.EmailExtraction
		if err := gdb.First(&ext, "email_id = ?", emailID).Error; err != nil {
			t.Fatalf("load extraction %s: %v", emailID, err)
		}
		if ext.Category == nil || *ext.Category != "Food" {
			t.Fatalf("expected extraction %s category 'Food', got %v", emailID, ext.Category)
		}
	}
	var remaining int64
	gdb.Model(&db.Category{}).Where("id IN ?", []string{coffee.ID, snacks.ID}).Count(&remaining)
	if remaining != 0 {
		t.Fatalf("expected both categories deleted, remaining=%d", remaining)
	}
	var otherCount int64
	gdb.Model(&db.Category{}).Where("id = ?", "cat-other").Count(&otherCount)
	if otherCount != 1 {
		t.Fatalf("expected Other category untouched")
	}
}

func TestCategories_DeleteBulkDefaultsReplacementToOther(t *testing.T) {
	gdb := openDomainTestDB(t)

	pets, err := CreateCategory(gdb, CreateCategoryInput{Name: "Pets", Icon: "PawPrint"})
	if err != nil {
		t.Fatalf("create Pets: %v", err)
	}
	txID, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 10000, OccurredAtUtc: "2026-11-21T08:50:00Z", Remark: "Vet", Category: &pets.Name,
	})
	if err != nil {
		t.Fatalf("create tx: %v", err)
	}

	if _, err := DeleteCategories(gdb, []string{pets.ID}, "   "); err != nil {
		t.Fatalf("DeleteCategories blank replacement: %v", err)
	}
	var got db.Transaction
	if err := gdb.First(&got, "id = ?", txID.ID).Error; err != nil {
		t.Fatalf("load tx: %v", err)
	}
	if got.CategoryID != "cat-other" {
		t.Fatalf("expected tx reassigned to Other, got %q", got.CategoryID)
	}
}

func TestCategories_DeleteBulkValidationAndRollback(t *testing.T) {
	gdb := openDomainTestDB(t)

	coffee, err := CreateCategory(gdb, CreateCategoryInput{Name: "Coffee", Icon: "Coffee"})
	if err != nil {
		t.Fatalf("create Coffee: %v", err)
	}
	snacks, err := CreateCategory(gdb, CreateCategoryInput{Name: "Snacks", Icon: "Cookie"})
	if err != nil {
		t.Fatalf("create Snacks: %v", err)
	}
	txID, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 10000, OccurredAtUtc: "2026-11-21T08:50:00Z", Remark: "Coffee", Category: &coffee.Name,
	})
	if err != nil {
		t.Fatalf("create tx: %v", err)
	}

	assertUntouched := func() {
		t.Helper()
		var count int64
		gdb.Model(&db.Category{}).Where("id IN ?", []string{coffee.ID, snacks.ID}).Count(&count)
		if count != 2 {
			t.Fatalf("expected both categories to remain, got %d", count)
		}
		var got db.Transaction
		if err := gdb.First(&got, "id = ?", txID.ID).Error; err != nil {
			t.Fatalf("load tx: %v", err)
		}
		if got.CategoryID != coffee.ID {
			t.Fatalf("expected tx untouched in %q, got %q", coffee.ID, got.CategoryID)
		}
	}

	_, err = DeleteCategories(gdb, []string{"", "  "}, "")
	requireValidationError(t, err)
	assertUntouched()

	_, err = DeleteCategories(gdb, []string{coffee.ID, "cat-missing"}, "Food")
	requireNotFoundError(t, err)
	assertUntouched()

	_, err = DeleteCategories(gdb, []string{coffee.ID, "cat-other"}, "Food")
	requireValidationError(t, err)
	assertUntouched()

	_, err = DeleteCategories(gdb, []string{coffee.ID}, "NoSuchCategory")
	requireValidationError(t, err)
	assertUntouched()

	_, err = DeleteCategories(gdb, []string{coffee.ID, snacks.ID}, "Snacks")
	requireValidationError(t, err)
	assertUntouched()
}

func TestTags_DeleteBulkCascadesAndLeavesTransactions(t *testing.T) {
	gdb := openDomainTestDB(t)

	work, err := CreateTag(gdb, CreateTagInput{Name: "Work"})
	if err != nil {
		t.Fatalf("create Work tag: %v", err)
	}
	trip, err := CreateTag(gdb, CreateTagInput{Name: "Trip"})
	if err != nil {
		t.Fatalf("create Trip tag: %v", err)
	}
	tx1, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 10000, OccurredAtUtc: "2026-11-21T08:50:00Z", Remark: "Flight",
	})
	if err != nil {
		t.Fatalf("create tx1: %v", err)
	}
	tx2, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 20000, OccurredAtUtc: "2026-11-21T09:00:00Z", Remark: "Hotel",
	})
	if err != nil {
		t.Fatalf("create tx2: %v", err)
	}
	for _, link := range []db.TransactionTag{
		{TransactionID: tx1.ID, TagID: work.ID, CreatedAtUtc: NowUtcIsoSeconds()},
		{TransactionID: tx1.ID, TagID: trip.ID, CreatedAtUtc: NowUtcIsoSeconds()},
		{TransactionID: tx2.ID, TagID: work.ID, CreatedAtUtc: NowUtcIsoSeconds()},
	} {
		if err := gdb.Create(&link).Error; err != nil {
			t.Fatalf("attach tag: %v", err)
		}
	}

	deleted, err := DeleteTags(gdb, []string{work.ID, trip.ID, work.ID})
	if err != nil {
		t.Fatalf("DeleteTags: %v", err)
	}
	if deleted != 2 {
		t.Fatalf("expected deletedCount 2 (deduped), got %d", deleted)
	}
	var linkCount int64
	gdb.Model(&db.TransactionTag{}).Where("tag_id IN ?", []string{work.ID, trip.ID}).Count(&linkCount)
	if linkCount != 0 {
		t.Fatalf("expected transaction_tags cascade, got %d links", linkCount)
	}
	var txCount int64
	gdb.Model(&db.Transaction{}).Where("id IN ?", []string{tx1.ID, tx2.ID}).Count(&txCount)
	if txCount != 2 {
		t.Fatalf("expected both transactions to survive, got %d", txCount)
	}
}

func TestTags_DeleteBulkValidationAndRollback(t *testing.T) {
	gdb := openDomainTestDB(t)

	work, err := CreateTag(gdb, CreateTagInput{Name: "Work"})
	if err != nil {
		t.Fatalf("create Work tag: %v", err)
	}

	_, err = DeleteTags(gdb, []string{"", "  "})
	requireValidationError(t, err)

	_, err = DeleteTags(gdb, []string{work.ID, "tag-missing"})
	requireNotFoundError(t, err)

	var count int64
	gdb.Model(&db.Tag{}).Where("id = ?", work.ID).Count(&count)
	if count != 1 {
		t.Fatalf("expected Work tag to survive rolled-back batch, got count=%d", count)
	}
}
