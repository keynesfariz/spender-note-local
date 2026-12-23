package domain

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"gorm.io/gorm"

	"cashnote/internal/db"
)

func TestTransactionInspector_DefersContentAndChecksCurrentMembership(t *testing.T) {
	gdb := openDomainTestDB(t)
	const timestamp = "2026-11-21T08:50:00Z"
	const rawJSON = `{"merchant":"private extraction"}`
	manual, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 1000, OccurredAtUtc: timestamp, Remark: "Manual",
	})
	if err != nil {
		t.Fatal(err)
	}
	manualInspector, err := GetTransactionInspector(gdb, manual.ID, nil)
	if err != nil || manualInspector.Transaction.SourceCount != 0 ||
		manualInspector.Sources == nil || len(manualInspector.Sources) != 0 {
		t.Fatalf("manual inspector = %#v, %v; want no sources", manualInspector, err)
	}

	amount := int64(50000)
	txIDs := make([]string, 0, 2)
	for i, emailID := range []string{"earlier", "later"} {
		seedTestEmail(t, gdb, emailID, 1795251000000+int64(i), timestamp)
		if err := gdb.Create(&db.EmailExtraction{
			ID: emailID + "-extraction", EmailID: emailID, EmailKind: "receipt",
			AmountMinor: &amount, Currency: strPtr("IDR"), OccurredAtUtc: strPtr(timestamp),
			MerchantRaw: strPtr("Coffee"), ExtractionModel: "test-model", RawLlmJSON: rawJSON,
		}).Error; err != nil {
			t.Fatal(err)
		}
		id, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
			EmailID: emailID, EmailKind: "receipt", AmountMinor: 50000, Currency: "IDR",
			OccurredAtUtc: timestamp, MerchantRaw: "Coffee", Category: "Food",
		})
		if err != nil {
			t.Fatal(err)
		}
		txIDs = append(txIDs, id)
	}

	if _, err := GetTransactionSourceBody(gdb, txIDs[0], "later"); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatalf("mismatched transaction/source returned %v", err)
	}

	combined, err := CombineTransactions(gdb, CombineTransactionsInput{
		TransactionIDs: txIDs, Remark: "Coffee", OccurredAtUtc: timestamp,
	})
	if err != nil {
		t.Fatal(err)
	}
	inspector, err := GetTransactionInspector(gdb, combined.ID, nil)
	if err != nil {
		t.Fatal(err)
	}
	if inspector.Transaction.ID != combined.ID ||
		len(inspector.Sources) != 2 || inspector.Sources[0].EmailID != "earlier" || inspector.Sources[1].EmailID != "later" {
		t.Fatalf("inspector detail = %#v", inspector)
	}
	encoded, err := json.Marshal(inspector)
	if err != nil {
		t.Fatal(err)
	}
	for _, private := range []string{"cleaned_text", "raw_llm_json", "Paid merchant", "private extraction"} {
		if strings.Contains(string(encoded), private) {
			t.Fatalf("inspector metadata contains %q", private)
		}
	}

	body, err := GetTransactionSourceBody(gdb, combined.ID, "later")
	if err != nil || body.CleanedText != "Paid merchant" {
		t.Fatalf("current source body = %#v, %v", body, err)
	}
	newID, err := SplitTransactionSource(gdb, combined.ID, "later")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := GetTransactionSourceBody(gdb, combined.ID, "later"); !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatalf("detached source body returned %v", err)
	}
	if body, err := GetTransactionSourceBody(gdb, newID, "later"); err != nil || body.CleanedText != "Paid merchant" {
		t.Fatalf("reattached source body = %#v, %v", body, err)
	}
}

func TestGetTransactionInspector_ResolvesScopedNeighborsInCanonicalOrder(t *testing.T) {
	gdb := openDomainTestDB(t)

	seed := []db.Transaction{
		{
			ID: "tx-1", SourceType: "manual", Kind: "expense", AmountMinor: 10000, Currency: "IDR",
			OccurredAtUtc: "2026-12-03T10:00:00Z", Remark: "Coffee", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-03T10:00:00Z", UpdatedAtUtc: "2026-12-03T10:00:00Z",
		},
		{
			ID: "tx-2", SourceType: "manual", Kind: "expense", AmountMinor: 20000, Currency: "IDR",
			OccurredAtUtc: "2026-12-02T10:00:00Z", Remark: "Lunch B", CategoryID: "cat-food",
			Reviewed: 1, CreatedAtUtc: "2026-12-02T10:05:00Z", UpdatedAtUtc: "2026-12-02T10:05:00Z",
		},
		{
			ID: "tx-3", SourceType: "manual", Kind: "expense", AmountMinor: 30000, Currency: "IDR",
			OccurredAtUtc: "2026-12-02T10:00:00Z", Remark: "Lunch A", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-02T10:00:00Z", UpdatedAtUtc: "2026-12-02T10:00:00Z",
		},
		{
			ID: "tx-4", SourceType: "manual", Kind: "expense", AmountMinor: 40000, Currency: "IDR",
			OccurredAtUtc: "2026-12-01T10:00:00Z", Remark: "Dinner", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-01T10:00:00Z", UpdatedAtUtc: "2026-12-01T10:00:00Z",
		},
	}
	for _, tx := range seed {
		if err := gdb.Create(&tx).Error; err != nil {
			t.Fatalf("seed %s: %v", tx.ID, err)
		}
	}

	noScope, err := GetTransactionInspector(gdb, "tx-2", nil)
	if err != nil {
		t.Fatalf("GetTransactionInspector(nil): %v", err)
	}
	if noScope.Neighbors != nil {
		t.Fatalf("expected nil Neighbors when scope is nil, got %+v", noScope.Neighbors)
	}

	mid, err := GetTransactionInspector(gdb, "tx-2", &ListTransactionsParams{})
	if err != nil {
		t.Fatalf("GetTransactionInspector(tx-2): %v", err)
	}
	if mid.Neighbors == nil || mid.Neighbors.PreviousID == nil || *mid.Neighbors.PreviousID != "tx-1" {
		t.Fatalf("tx-2 PreviousID=%v, want tx-1", mid.Neighbors)
	}
	if mid.Neighbors.NextID == nil || *mid.Neighbors.NextID != "tx-3" {
		t.Fatalf("tx-2 NextID=%v, want tx-3", mid.Neighbors)
	}

	first, err := GetTransactionInspector(gdb, "tx-1", &ListTransactionsParams{})
	if err != nil {
		t.Fatalf("GetTransactionInspector(tx-1): %v", err)
	}
	if first.Neighbors.PreviousID != nil || first.Neighbors.NextID == nil || *first.Neighbors.NextID != "tx-2" {
		t.Fatalf("tx-1 neighbors=%+v, want prev=nil next=tx-2", first.Neighbors)
	}

	last, err := GetTransactionInspector(gdb, "tx-4", &ListTransactionsParams{})
	if err != nil {
		t.Fatalf("GetTransactionInspector(tx-4): %v", err)
	}
	if last.Neighbors.PreviousID == nil || *last.Neighbors.PreviousID != "tx-3" || last.Neighbors.NextID != nil {
		t.Fatalf("tx-4 neighbors=%+v, want prev=tx-3 next=nil", last.Neighbors)
	}

	unreviewed, err := GetTransactionInspector(gdb, "tx-2", &ListTransactionsParams{UnreviewedOnly: true})
	if err != nil {
		t.Fatalf("GetTransactionInspector(unreviewed): %v", err)
	}
	if unreviewed.Neighbors.PreviousID == nil || *unreviewed.Neighbors.PreviousID != "tx-1" {
		t.Fatalf("unreviewed PreviousID=%+v, want tx-1", unreviewed.Neighbors)
	}
	if unreviewed.Neighbors.NextID == nil || *unreviewed.Neighbors.NextID != "tx-3" {
		t.Fatalf("unreviewed NextID=%+v, want tx-3", unreviewed.Neighbors)
	}
}

func TestGetTransactionInspector_ResolvesNeighborsAcrossSortModes(t *testing.T) {
	gdb := openDomainTestDB(t)
	acctA := seedTestAccount(t, gdb, "acct-insp-a", "Bank A", "IDR")
	acctB := seedTestAccount(t, gdb, "acct-insp-b", "Wallet B", "IDR")
	destAmount := int64(120000)
	destCur := "IDR"
	seed := []db.Transaction{
		{
			ID: "tx-a", SourceType: "manual", Kind: "expense", AmountMinor: 50000, Currency: "IDR",
			OccurredAtUtc: "2026-12-03T10:00:00Z", Remark: "Tie newer", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-03T10:00:00Z", UpdatedAtUtc: "2026-12-03T10:00:00Z",
		},
		{
			ID: "tx-b", SourceType: "manual", Kind: "income", AccountID: &acctA, AmountMinor: 50000, Currency: "IDR",
			OccurredAtUtc: "2026-12-02T10:00:00Z", Remark: "Tie older", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-02T10:00:00Z", UpdatedAtUtc: "2026-12-02T10:00:00Z",
		},
		{
			ID: "tx-c", SourceType: "manual", Kind: "transfer", AccountID: &acctA, DestinationAccountID: &acctB,
			AmountMinor: 120000, Currency: "IDR", DestinationAmountMinor: &destAmount, DestinationCurrency: &destCur,
			OccurredAtUtc: "2026-12-01T10:00:00Z", Remark: "Largest oldest", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-01T10:00:00Z", UpdatedAtUtc: "2026-12-01T10:00:00Z",
		},
		{
			ID: "tx-d", SourceType: "manual", Kind: "expense", AmountMinor: 15000, Currency: "IDR",
			OccurredAtUtc: "2026-12-04T10:00:00Z", Remark: "Smallest newest", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-04T10:00:00Z", UpdatedAtUtc: "2026-12-04T10:00:00Z",
		},
	}
	for _, tx := range seed {
		if err := gdb.Create(&tx).Error; err != nil {
			t.Fatalf("seed %s: %v", tx.ID, err)
		}
	}

	sortModes := []string{"newest", "oldest", "amount_desc", "amount_asc"}
	for _, mode := range sortModes {
		list, err := ListTransactions(gdb, ListTransactionsParams{LedgerRange: "all", Sort: mode})
		if err != nil {
			t.Fatalf("ListTransactions(sort=%q): %v", mode, err)
		}
		for i, item := range list.Items {
			inspector, err := GetTransactionInspector(gdb, item.ID, &ListTransactionsParams{Sort: mode})
			if err != nil {
				t.Fatalf("GetTransactionInspector(%s, sort=%q): %v", item.ID, mode, err)
			}
			var wantPrev, wantNext *string
			if i > 0 {
				p := list.Items[i-1].ID
				wantPrev = &p
			}
			if i+1 < len(list.Items) {
				n := list.Items[i+1].ID
				wantNext = &n
			}
			gotPrev := inspector.Neighbors.PreviousID
			gotNext := inspector.Neighbors.NextID
			if (wantPrev == nil) != (gotPrev == nil) || (wantPrev != nil && *wantPrev != *gotPrev) {
				t.Fatalf("sort=%q id=%s PreviousID=%v want %v", mode, item.ID, gotPrev, wantPrev)
			}
			if (wantNext == nil) != (gotNext == nil) || (wantNext != nil && *wantNext != *gotNext) {
				t.Fatalf("sort=%q id=%s NextID=%v want %v", mode, item.ID, gotNext, wantNext)
			}
		}
	}

	_, err := GetTransactionInspector(gdb, "tx-a", &ListTransactionsParams{Sort: "invalid"})
	var valErr *ValidationError
	if !errors.As(err, &valErr) {
		t.Fatalf("invalid sort error = %T (%v), want *ValidationError", err, err)
	}
}
