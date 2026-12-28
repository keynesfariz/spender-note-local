package domain

import (
	"testing"
	"time"

	"gorm.io/gorm"

	"cashnote/internal/db"
)

func int64Ptr(value int64) *int64 {
	return &value
}

func TestListTransactions_ExtendedFilters(t *testing.T) {
	gdb := openDomainTestDB(t)
	tagged, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 1000, OccurredAtUtc: "2026-11-20T08:00:00Z", Remark: "Tagged expense",
		TagIDs: []string{},
	})
	if err != nil {
		t.Fatal(err)
	}
	tag, err := CreateTag(gdb, CreateTagInput{Name: "work"})
	if err != nil {
		t.Fatal(err)
	}
	taggedOther, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 2500, OccurredAtUtc: "2026-11-21T08:00:00Z", Remark: "Tagged other",
		TagIDs: []string{tag.ID},
	})
	if err != nil {
		t.Fatal(err)
	}

	untagged, err := ListTransactions(gdb, ListTransactionsParams{UntaggedOnly: true, LedgerRange: "all"})
	if err != nil {
		t.Fatal(err)
	}
	if untagged.TotalCount != 1 || untagged.Items[0].ID != tagged.ID {
		t.Fatalf("untagged filter mismatch: %+v", untagged.Items)
	}

	bounded, err := ListTransactions(gdb, ListTransactionsParams{
		LedgerRange: "all", MinAmountMinor: int64Ptr(1000), MaxAmountMinor: int64Ptr(1000),
	})
	if err != nil {
		t.Fatal(err)
	}
	if bounded.TotalCount != 1 || bounded.Items[0].ID != tagged.ID {
		t.Fatalf("amount bounds mismatch: %+v", bounded.Items)
	}

	zero := int64(0)
	zeroMax, err := ListTransactions(gdb, ListTransactionsParams{
		LedgerRange: "all", MaxAmountMinor: &zero,
	})
	if err != nil {
		t.Fatal(err)
	}
	if zeroMax.TotalCount != 0 {
		t.Fatalf("zero max amount should match no positive transactions, got %d", zeroMax.TotalCount)
	}

	typed, err := ListTransactions(gdb, ListTransactionsParams{Kind: "expense", LedgerRange: "all"})
	if err != nil {
		t.Fatal(err)
	}
	if typed.TotalCount != 2 || len(typed.Items) != 2 {
		t.Fatalf("expected both expense transactions, got %+v", typed)
	}
	gotIDs := map[string]bool{}
	for _, item := range typed.Items {
		gotIDs[item.ID] = true
	}
	if !gotIDs[tagged.ID] || !gotIDs[taggedOther.ID] {
		t.Fatalf("expected both created expense rows, got %+v", typed.Items)
	}
}

func TestTransactions_FilterByCategoryOrTagNamedAll(t *testing.T) {
	gdb := openDomainTestDB(t)
	category, err := CreateCategory(gdb, CreateCategoryInput{Name: "all", Icon: "Tag"})
	if err != nil {
		t.Fatal(err)
	}
	tag, err := CreateTag(gdb, CreateTagInput{Name: "all"})
	if err != nil {
		t.Fatal(err)
	}
	match, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor:   100,
		OccurredAtUtc: "2026-11-21T08:00:00Z",
		Remark:        "Matching transaction",
		Category:      &category.Name,
		TagIDs:        []string{tag.ID},
	})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor:   200,
		OccurredAtUtc: "2026-11-21T09:00:00Z",
		Remark:        "Other transaction",
	}); err != nil {
		t.Fatal(err)
	}
	for _, filter := range []ListTransactionsParams{{Category: "all"}, {Tag: "all"}} {
		result, err := ListTransactions(gdb, filter)
		if err != nil {
			t.Fatal(err)
		}
		if result.TotalCount != 1 || len(result.Items) != 1 || result.Items[0].ID != match.ID {
			t.Fatalf("filter %+v should return only %s, got %+v", filter, match.ID, result.Items)
		}
	}
}

func TestListTransactions_LedgerRange(t *testing.T) {
	gdb := openDomainTestDB(t)
	now := time.Date(2026, 11, 25, 18, 0, 0, 0, time.UTC)
	for _, timestamp := range []string{"2026-11-25T10:00:00Z", "2026-11-25T18:00:00Z"} {
		if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
			AmountMinor: 100, OccurredAtUtc: timestamp, Remark: "Test",
		}); err != nil {
			t.Fatal(err)
		}
	}
	cases := []struct {
		name          string
		params        ListTransactionsParams
		count         int64
		wantDate      string
		wantTimestamp string
	}{
		{"legacy all dates", ListTransactionsParams{}, 2, "", ""},
		{"explicit all dates", ListTransactionsParams{LedgerRange: "all"}, 2, "", ""},
		{"local today", ListTransactionsParams{LedgerRange: "dates"}, 1, "2026-11-26", "2026-11-25T18:00:00Z"},
		{"end only", ListTransactionsParams{LedgerRange: "dates", EndDate: "2026-11-26"}, 1, "2026-11-26", "2026-11-25T18:00:00Z"},
		{"start only", ListTransactionsParams{LedgerRange: "dates", StartDate: "2026-11-25"}, 1, "2026-11-25", "2026-11-25T10:00:00Z"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := listTransactionsAt(gdb, tc.params, now)
			if err != nil || got.TotalCount != tc.count {
				t.Fatalf("list = %+v, %v, want count %d", got, err, tc.count)
			}
			if tc.wantDate != "" {
				if got.Ledger == nil || got.Ledger.StartDate != tc.wantDate || got.Ledger.EndDate != tc.wantDate ||
					got.Ledger.Today != "2026-11-26" || got.Ledger.NextDayUtc != "2026-11-26T17:00:00Z" {
					t.Fatalf("unexpected ledger dates: %+v", got.Ledger)
				}
				if len(got.Items) != 1 || got.Items[0].OccurredAtUtc != tc.wantTimestamp {
					t.Fatalf("unexpected ledger rows: %+v", got.Items)
				}
			}
		})
	}
}

func TestListTransactions_LedgerRangeDST(t *testing.T) {
	gdb := openDomainTestDB(t)
	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Update("timezone", "America/New_York").Error; err != nil {
		t.Fatal(err)
	}
	for _, stamp := range []string{"2026-03-08T04:59:59Z", "2026-03-08T05:00:00Z", "2026-03-09T04:00:00Z"} {
		if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
			AmountMinor: 100, OccurredAtUtc: stamp, Remark: "DST example",
		}); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Date(2026, 3, 8, 19, 0, 0, 0, time.UTC)
	list, err := listTransactionsAt(gdb, ListTransactionsParams{LedgerRange: "dates"}, now)
	if err != nil || len(list.Items) != 1 || list.Items[0].OccurredAtUtc != "2026-03-08T05:00:00Z" {
		t.Fatalf("unexpected DST ledger: %+v, %v", list, err)
	}
	if list.Ledger.Today != "2026-03-08" || list.Ledger.NextDayUtc != "2026-03-09T04:00:00Z" {
		t.Fatalf("unexpected local day boundary: %+v", list.Ledger)
	}
}

func TestListTransactions_LedgerRangeMissingMidnight(t *testing.T) {
	gdb := openDomainTestDB(t)
	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Update("timezone", "America/Santiago").Error; err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 9, 6, 3, 30, 0, 0, time.UTC)
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 100, OccurredAtUtc: "2026-09-06T03:59:59Z", Remark: "Before skipped midnight",
	}); err != nil {
		t.Fatal(err)
	}
	list, err := listTransactionsAt(gdb, ListTransactionsParams{LedgerRange: "dates"}, now)
	if err != nil || len(list.Items) != 1 {
		t.Fatalf("expected date range to retain the last hour: %+v, %v", list, err)
	}
	if list.Ledger.Today != "2026-09-05" || list.Ledger.NextDayUtc != "2026-09-06T04:00:00Z" {
		t.Fatalf("unexpected local day boundary: %+v", list.Ledger)
	}
}

func TestMonthlySpending_IncomeFiltersAndMonthlyCardPayments(t *testing.T) {
	gdb := openDomainTestDB(t)
	category, err := CreateCategory(gdb, CreateCategoryInput{Name: "Dinner", Icon: "Tag"})
	if err != nil {
		t.Fatal(err)
	}
	dinner, err := CreateTag(gdb, CreateTagInput{Name: "Dinner"})
	if err != nil {
		t.Fatal(err)
	}
	extra, err := CreateTag(gdb, CreateTagInput{Name: "Extra"})
	if err != nil {
		t.Fatal(err)
	}
	funding := seedTestAccount(t, gdb, "funding", "Wallet", "IDR")
	if err := gdb.Model(&db.Account{}).Where("id = ?", funding).Update("type", "digital_wallet").Error; err != nil {
		t.Fatal(err)
	}
	card := seedTestAccount(t, gdb, "card", "Local card", "IDR")
	foreignCard := seedTestAccount(t, gdb, "foreign-card", "Foreign card", "USD")
	seed := func(tx db.Transaction, tags ...string) {
		t.Helper()
		tx.SourceType = "manual"
		tx.AccountID = &funding
		tx.CreatedAtUtc = tx.OccurredAtUtc
		tx.UpdatedAtUtc = tx.OccurredAtUtc
		if tx.CategoryID == "" {
			tx.CategoryID = category.ID
		}
		if tx.Currency == "" {
			tx.Currency = "IDR"
		}
		if err := gdb.Create(&tx).Error; err != nil {
			t.Fatal(err)
		}
		for _, tag := range tags {
			if err := gdb.Create(&db.TransactionTag{TransactionID: tx.ID, TagID: tag, CreatedAtUtc: tx.CreatedAtUtc}).Error; err != nil {
				t.Fatal(err)
			}
		}
	}

	seed(db.Transaction{ID: "expense", AmountMinor: 1_000_000, Remark: "Shared dinner", OccurredAtUtc: "2026-11-30T16:59:59Z"}, dinner.ID, extra.ID)
	seed(db.Transaction{ID: "income", Kind: "income", AmountMinor: 750_000, Remark: "Income", OccurredAtUtc: "2026-11-30T16:59:59Z"}, dinner.ID)
	cardAmount, foreignAmount := int64(900_000), int64(1000)
	localCurrency, foreignCurrency := "IDR", "USD"
	seed(db.Transaction{ID: "local-paid", Kind: "transfer", AmountMinor: cardAmount, Remark: "Local transfer", DestinationAccountID: &card, DestinationAmountMinor: &cardAmount, DestinationCurrency: &localCurrency, OccurredAtUtc: "2026-11-25T10:00:00Z"}, dinner.ID)
	seed(db.Transaction{ID: "foreign-paid", Kind: "transfer", AmountMinor: 200_000, Remark: "Foreign transfer", DestinationAccountID: &foreignCard, DestinationAmountMinor: &foreignAmount, DestinationCurrency: &foreignCurrency, OccurredAtUtc: "2026-11-25T10:00:00Z"})
	seed(db.Transaction{ID: "untagged-income", Kind: "income", AmountMinor: 500_000, Remark: "Income", OccurredAtUtc: "2026-11-30T16:59:59Z"})
	seed(db.Transaction{ID: "next-month-income", Kind: "income", AmountMinor: 150_000, Remark: "Income", OccurredAtUtc: "2026-11-30T17:00:00Z"}, dinner.ID)
	seed(db.Transaction{ID: "foreign-expense", AmountMinor: 100, Currency: "USD", Remark: "Foreign expense", OccurredAtUtc: "2026-11-27T10:00:00Z"}, dinner.ID)
	for _, tc := range []struct {
		name, month, category, tag                                              string
		expenses, income, net, payments, foreignEntries, foreignPayments, count int64
	}{
		{"unfiltered with additional income", "2026-11", "", "", 1_000_000, 1_250_000, -250_000, 900_000, 1, 1, 4},
		{"intersect category and tag", "2026-11", category.Name, dinner.ID, 1_000_000, 750_000, 250_000, 900_000, 1, 1, 3},
		{"uppercase tag excludes untagged income", "2026-11", "", "DINNER", 1_000_000, 750_000, 250_000, 900_000, 1, 1, 3},
		{"excluded category retains all card payments", "2026-11", "Different category", dinner.ID, 0, 0, 0, 900_000, 0, 1, 0},
		{"next calendar month can be negative", "2026-12", "", dinner.ID, 0, 150_000, -150_000, 0, 0, 0, 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s, err := GetFilteredMonthlySpendingSummary(gdb, tc.month, tc.category, tc.tag)
			if err != nil {
				t.Fatal(err)
			}
			if s.TotalSpentMinor != tc.expenses || s.IncomeMinor != tc.income || s.NetSpentMinor != tc.net ||
				s.CardPaymentsMinor != tc.payments || s.ForeignCurrencyCount != tc.foreignEntries || s.ForeignCardPaymentCount != tc.foreignPayments ||
				s.TransactionCount != tc.count {
				t.Fatalf("unexpected summary: %+v", s)
			}
			if tc.expenses > 0 && (len(s.ByCategory) != 1 || s.ByCategory[0].TotalMinor != tc.expenses || s.ByCategory[0].Count != 1) {
				t.Fatalf("category total must stay expense-only and count tagged expense once: %+v", s.ByCategory)
			}
			byTagKey := make(map[string]SpendingGroupRow, len(s.ByTag))
			for _, row := range s.ByTag {
				byTagKey[row.Key] = row
			}
			switch {
			case tc.expenses == 0 && tc.income == 0:
				if len(s.ByTag) != 0 {
					t.Fatalf("byTag must be empty when no local entries exist: %+v", s.ByTag)
				}
			case tc.month == "2026-12":
				if len(s.ByTag) != 1 || byTagKey[dinner.ID].ExpenseMinor != 0 || byTagKey[dinner.ID].IncomeMinor != 150_000 {
					t.Fatalf("unexpected Dec byTag: %+v", s.ByTag)
				}
			default:
				wantLen := 2
				if tc.tag == "" {
					wantLen = 3
				}
				if len(s.ByTag) != wantLen ||
					byTagKey[dinner.ID].ExpenseMinor != 1_000_000 || byTagKey[dinner.ID].IncomeMinor != 750_000 ||
					byTagKey[extra.ID].ExpenseMinor != 1_000_000 || byTagKey[extra.ID].IncomeMinor != 0 ||
					(tc.tag == "" && (byTagKey["untagged"].ExpenseMinor != 0 || byTagKey["untagged"].IncomeMinor != 500_000)) {
					t.Fatalf("unexpected byTag rows: %+v", s.ByTag)
				}
			}
		})
	}
}

func TestListTransactions_TransferKindMatchesEitherAccount(t *testing.T) {
	gdb := openDomainTestDB(t)
	from := seedTestAccount(t, gdb, "from-account", "Source card", "IDR")
	to := seedTestAccount(t, gdb, "to-account", "Destination card", "USD")
	unrelated := seedTestAccount(t, gdb, "unrelated-account", "Unrelated account", "IDR")
	timestamp, toPosting := "2026-11-22T10:00:00Z", "2026-11-22T11:00:00Z"
	row, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 100_000, OccurredAtUtc: timestamp, Remark: "Transfer", AccountID: &from,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := gdb.Model(&db.Transaction{}).Where("id = ?", row.ID).Updates(map[string]any{
		"kind": "transfer", "destination_account_id": to, "destination_amount_minor": 500,
		"destination_currency": "USD", "source_posted_at_utc": timestamp, "destination_posted_at_utc": toPosting,
	}).Error; err != nil {
		t.Fatal(err)
	}
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 100_000, OccurredAtUtc: timestamp, Remark: "Expense", AccountID: &from,
	}); err != nil {
		t.Fatal(err)
	}

	for _, scope := range []struct {
		account string
		count   int64
	}{{from, 1}, {to, 1}, {"", 1}, {unrelated, 0}} {
		result, err := ListTransactions(gdb, ListTransactionsParams{AccountID: scope.account, Kind: "transfer"})
		if err != nil {
			t.Fatal(err)
		}
		if result.TotalCount != scope.count || int64(len(result.Items)) != scope.count {
			t.Fatalf("account scope %q should contain %d transfer(s): %+v", scope.account, scope.count, result)
		}
		for _, item := range result.Items {
			if item.ID != row.ID || item.Kind != "transfer" || item.DestinationAccountName == nil || *item.DestinationAccountName != "Destination card" || item.DestinationPostedAtUtc == nil || *item.DestinationPostedAtUtc != toPosting {
				t.Fatalf("unexpected transfer details: %+v", item)
			}
		}
	}
	detail, err := GetTransactionInspector(gdb, row.ID, nil)
	if err != nil {
		t.Fatal(err)
	}
	if item := detail.Transaction; item.AccountID == nil || *item.AccountID != from || item.DestinationAccountID == nil || *item.DestinationAccountID != to ||
		item.DestinationAmountMinor == nil || *item.DestinationAmountMinor != 500 || item.DestinationCurrency == nil || *item.DestinationCurrency != "USD" ||
		item.SourcePostedAtUtc == nil || *item.SourcePostedAtUtc != timestamp {
		t.Fatalf("missing transfer sides in detail: %+v", item)
	}
}

func TestListTransactions_SourceTypeFilter(t *testing.T) {
	gdb := openDomainTestDB(t)
	nowUtc := NowUtcIsoSeconds()

	manualReviewed, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor:   15000,
		OccurredAtUtc: "2026-11-20T05:00:00Z",
		Remark:        "Manual Cafe",
	})
	if err != nil {
		t.Fatal(err)
	}

	catID, err := validateTransactionCategoryID(gdb, DefaultCategory)
	if err != nil {
		t.Fatal(err)
	}
	gmailTx := db.Transaction{
		ID:            "tx-gmail-1",
		SourceType:    "gmail",
		Kind:          "expense",
		AmountMinor:   25000,
		Currency:      "IDR",
		OccurredAtUtc: "2026-11-20T06:00:00Z",
		Remark:        "Gmail Store",
		CategoryID:    catID,
		Reviewed:      0,
		CreatedAtUtc:  nowUtc,
		UpdatedAtUtc:  nowUtc,
	}
	manualUnreviewed := db.Transaction{
		ID:            "tx-manual-unreviewed",
		SourceType:    "manual",
		Kind:          "expense",
		AmountMinor:   35000,
		Currency:      "IDR",
		OccurredAtUtc: "2026-11-20T07:00:00Z",
		Remark:        "Imported Cafe",
		CategoryID:    catID,
		Reviewed:      0,
		CreatedAtUtc:  nowUtc,
		UpdatedAtUtc:  nowUtc,
	}
	if err := gdb.Create(&gmailTx).Error; err != nil {
		t.Fatal(err)
	}
	if err := gdb.Create(&manualUnreviewed).Error; err != nil {
		t.Fatal(err)
	}

	allRes, err := ListTransactions(gdb, ListTransactionsParams{SourceType: "all"})
	if err != nil || allRes.TotalCount != 3 {
		t.Fatalf("all source filter = %+v, %v; want 3", allRes, err)
	}

	gmailRes, err := ListTransactions(gdb, ListTransactionsParams{SourceType: "gmail"})
	if err != nil || gmailRes.TotalCount != 1 || gmailRes.Items[0].ID != gmailTx.ID {
		t.Fatalf("gmail source filter = %+v, %v; want %s", gmailRes, err, gmailTx.ID)
	}

	manualRes, err := ListTransactions(gdb, ListTransactionsParams{SourceType: "manual"})
	if err != nil || manualRes.TotalCount != 2 {
		t.Fatalf("manual source filter = %+v, %v; want 2 (including %s)", manualRes, err, manualReviewed.ID)
	}

	unreviewedManualRes, err := ListTransactions(gdb, ListTransactionsParams{SourceType: "manual", UnreviewedOnly: true})
	if err != nil || unreviewedManualRes.TotalCount != 1 || unreviewedManualRes.Items[0].ID != manualUnreviewed.ID {
		t.Fatalf("manual+unreviewed filter = %+v, %v; want %s", unreviewedManualRes, err, manualUnreviewed.ID)
	}

	if _, err := ListTransactions(gdb, ListTransactionsParams{SourceType: "csv"}); err == nil {
		t.Fatalf("expected error for invalid sourceType")
	}
}

func TestListTransactions_FiltersDestinationAccountTypeBeforePagination(t *testing.T) {
	gdb := openDomainTestDB(t)
	card := seedTestAccount(t, gdb, "credit-card", "Credit card", "IDR")
	bank := seedTestAccount(t, gdb, "bank", "Bank", "IDR")
	if err := gdb.Model(&db.Account{}).Where("id = ?", bank).Update("type", "debit_card").Error; err != nil {
		t.Fatal(err)
	}

	seedTransfer := func(remark, timestamp, from, to string) string {
		t.Helper()
		row, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
			AmountMinor: 100_000, OccurredAtUtc: timestamp, Remark: remark, AccountID: &from,
		})
		if err != nil {
			t.Fatal(err)
		}
		if err := gdb.Model(&db.Transaction{}).Where("id = ?", row.ID).Updates(map[string]any{
			"kind": "transfer", "destination_account_id": to,
			"destination_amount_minor": 100_000, "destination_currency": "IDR",
		}).Error; err != nil {
			t.Fatal(err)
		}
		return row.ID
	}

	newest := seedTransfer("From card", "2026-11-22T12:00:00Z", card, bank)
	first := seedTransfer("First card payment", "2026-11-22T11:00:00Z", bank, card)
	second := seedTransfer("Second card payment", "2026-11-22T10:00:00Z", bank, card)

	for _, tc := range []struct {
		destinationType string
		page            int
		wantCount       int64
		wantID          string
	}{
		{"credit_card", 1, 2, first},
		{"credit_card", 2, 2, second},
		{"", 1, 3, newest},
	} {
		result, err := ListTransactions(gdb, ListTransactionsParams{
			Kind: "transfer", LedgerRange: "all", DestinationAccountType: tc.destinationType, Page: tc.page, PageSize: 1,
		})
		if err != nil {
			t.Fatal(err)
		}
		if result.TotalInRangeCount != 3 {
			t.Fatalf("destination type %q page %d changed the overall range count: got %d, want 3",
				tc.destinationType, tc.page, result.TotalInRangeCount)
		}
		if result.TotalCount != tc.wantCount || len(result.Items) != 1 || result.Items[0].ID != tc.wantID {
			t.Fatalf("destination type %q page %d expected count %d and item %q: %+v",
				tc.destinationType, tc.page, tc.wantCount, tc.wantID, result)
		}
	}
}

func TestMonthlySpending_ByTagMultiTagUntaggedAndNoCap(t *testing.T) {
	gdb := openDomainTestDB(t)
	configureTestLocale(t, gdb, "Asia/Jakarta", "IDR")
	catFood := "Food"

	// Create 11 regular tags plus a user tag literally named "Untagged" (12 tags total).
	tagNames := []string{
		"Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot",
		"Golf", "Hotel", "India", "Juliet", "Kilo", "Untagged",
	}
	tags := make([]*TagSummary, len(tagNames))
	for i, name := range tagNames {
		tg, err := CreateTag(gdb, CreateTagInput{Name: name})
		if err != nil {
			t.Fatalf("CreateTag %q: %v", name, err)
		}
		tags[i] = tg
	}

	// Single multi-tag expense attached to all 12 tags counts full amount under each tag.
	allTagIDs := make([]string, len(tags))
	for i, tg := range tags {
		allTagIDs[i] = tg.ID
	}
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor:   500_000,
		OccurredAtUtc: "2026-11-10T05:00:00Z",
		Remark:        "Team offsite",
		Category:      &catFood,
		TagIDs:        allTagIDs,
	}); err != nil {
		t.Fatalf("create multi-tag tx: %v", err)
	}

	// Second expense on Alpha only to verify ordering and distinct totals.
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor:   200_000,
		OccurredAtUtc: "2026-11-11T05:00:00Z",
		Remark:        "Alpha extra",
		Category:      &catFood,
		TagIDs:        []string{tags[0].ID},
	}); err != nil {
		t.Fatalf("create Alpha extra tx: %v", err)
	}

	// Untagged expense should produce synthetic key="untagged", label="Untagged", distinct from user tag.
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor:   150_000,
		OccurredAtUtc: "2026-11-12T05:00:00Z",
		Remark:        "Loose cash",
		Category:      &catFood,
	}); err != nil {
		t.Fatalf("create untagged tx: %v", err)
	}

	unfiltered, err := GetFilteredMonthlySpendingSummary(gdb, "2026-11", "", "")
	if err != nil {
		t.Fatalf("GetFilteredMonthlySpendingSummary: %v", err)
	}
	if unfiltered.TotalSpentMinor != 850_000 {
		t.Fatalf("TotalSpentMinor = %d, want 850000", unfiltered.TotalSpentMinor)
	}
	if len(unfiltered.ByTag) != 13 {
		t.Fatalf("expected all 12 user tags + synthetic Untagged without a top-10 cap, got %d: %+v", len(unfiltered.ByTag), unfiltered.ByTag)
	}
	if unfiltered.ByTag[0].Key != tags[0].ID || unfiltered.ByTag[0].Label != "Alpha" ||
		unfiltered.ByTag[0].TotalMinor != 700_000 || unfiltered.ByTag[0].Count != 2 {
		t.Fatalf("unexpected top tag row: %+v", unfiltered.ByTag[0])
	}

	var syntheticCount, userUntaggedCount int
	for _, row := range unfiltered.ByTag {
		if row.Key == "untagged" {
			syntheticCount++
			if row.Label != "Untagged" || row.TotalMinor != 150_000 || row.Count != 1 {
				t.Fatalf("unexpected synthetic untagged row: %+v", row)
			}
		}
		if row.Key == tags[11].ID {
			userUntaggedCount++
			if row.Label != "Untagged" || row.TotalMinor != 500_000 || row.Count != 1 {
				t.Fatalf("unexpected user Untagged tag row: %+v", row)
			}
		}
	}
	if syntheticCount != 1 || userUntaggedCount != 1 {
		t.Fatalf("expected 1 synthetic and 1 user Untagged row, got synthetic=%d user=%d", syntheticCount, userUntaggedCount)
	}

	// Tag filter retains matching expenses; header stays non-duplicated while byTag stays aligned.
	byAlpha, err := GetFilteredMonthlySpendingSummary(gdb, "2026-11", catFood, tags[0].ID)
	if err != nil {
		t.Fatalf("filtered summary: %v", err)
	}
	if byAlpha.TotalSpentMinor != 700_000 {
		t.Fatalf("filtered TotalSpentMinor = %d, want 700000", byAlpha.TotalSpentMinor)
	}
	for _, row := range byAlpha.ByTag {
		if row.Key == "untagged" {
			t.Fatalf("filtered by real tag should exclude synthetic untagged row: %+v", row)
		}
	}

	untaggedList, err := ListTransactions(gdb, ListTransactionsParams{
		Month: "2026-11",
		Tag:   "__untagged__",
	})
	if err != nil {
		t.Fatalf("ListTransactions __untagged__: %v", err)
	}
	if untaggedList.TotalCount != 1 || len(untaggedList.Items) != 1 || untaggedList.Items[0].Remark != "Loose cash" {
		t.Fatalf("expected only untagged 'Loose cash' tx, got %+v", untaggedList.Items)
	}

	userUntaggedList, err := ListTransactions(gdb, ListTransactionsParams{
		Month: "2026-11",
		Tag:   "Untagged",
	})
	if err != nil {
		t.Fatalf("ListTransactions user 'Untagged' tag: %v", err)
	}
	if userUntaggedList.TotalCount != 1 || len(userUntaggedList.Items) != 1 || userUntaggedList.Items[0].Remark == "Loose cash" {
		t.Fatalf("expected only user-tagged 'Untagged' tx, got %+v", userUntaggedList.Items)
	}
}

func TestListTransactions_SearchMatchesRemarkAndNote(t *testing.T) {
	gdb := openDomainTestDB(t)
	acct := seedTestAccount(t, gdb, "acct-search", "Card", "IDR")
	seedTestEmail(t, gdb, "em-search", 1795251000000, "2026-11-21T08:50:00Z")
	extractedID, err := SaveExtractedTransaction(gdb, ExtractedTransactionInput{
		EmailID: "em-search", EmailKind: "receipt", AmountMinor: 10000, Currency: "IDR",
		OccurredAtUtc: "2026-11-21T08:50:00Z", MerchantRaw: "HiddenRawMerchant", Category: "Food", ResolvedAccountID: &acct,
	})
	if err != nil {
		t.Fatal(err)
	}
	editedRemark := "Friendly Cafe"
	noteMatch := "Team reimbursement note"
	if _, err := UpdateTransaction(gdb, extractedID, UpdateTransactionInput{Remark: &editedRemark, HasNote: true, Note: &noteMatch}); err != nil {
		t.Fatal(err)
	}
	other, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 5000, OccurredAtUtc: "2026-11-21T09:00:00Z", Remark: "Bookstore", AccountID: &acct,
	})
	if err != nil {
		t.Fatal(err)
	}

	byRemark, err := ListTransactions(gdb, ListTransactionsParams{Search: "friendly", LedgerRange: "all"})
	if err != nil || len(byRemark.Items) != 1 || byRemark.Items[0].ID != extractedID {
		t.Fatalf("expected Search on remark to match extractedID (%v), got %+v", err, byRemark)
	}
	byNote, err := ListTransactions(gdb, ListTransactionsParams{Search: "reimbursement", LedgerRange: "all"})
	if err != nil || len(byNote.Items) != 1 || byNote.Items[0].ID != extractedID {
		t.Fatalf("expected Search on note to match extractedID (%v), got %+v", err, byNote)
	}
	byRawMerchant, err := ListTransactions(gdb, ListTransactionsParams{Search: "HiddenRawMerchant", LedgerRange: "all"})
	if err != nil || len(byRawMerchant.Items) != 0 {
		t.Fatalf("expected Search not to match unreferenced email_extractions.merchant_raw (other=%s), got %+v", other.ID, byRawMerchant)
	}
}

func seedSortFixture(t *testing.T, gdb *gorm.DB) {
	t.Helper()
	acctA := seedTestAccount(t, gdb, "acct-sort-a", "Bank A", "IDR")
	acctB := seedTestAccount(t, gdb, "acct-sort-b", "Wallet B", "IDR")
	destAmount := int64(120000)
	destCur := "IDR"
	seed := []db.Transaction{
		{
			ID: "tx-a", SourceType: "manual", Kind: "expense", AmountMinor: 50000, Currency: "IDR",
			OccurredAtUtc: "2026-12-03T10:00:00Z", Remark: "Expense newest tie", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-03T10:00:00Z", UpdatedAtUtc: "2026-12-03T10:00:00Z",
		},
		{
			ID: "tx-b", SourceType: "manual", Kind: "income", AccountID: &acctA, AmountMinor: 50000, Currency: "IDR",
			OccurredAtUtc: "2026-12-02T10:00:00Z", Remark: "Income older tie", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-02T10:00:00Z", UpdatedAtUtc: "2026-12-02T10:00:00Z",
		},
		{
			ID: "tx-c", SourceType: "manual", Kind: "transfer", AccountID: &acctA, DestinationAccountID: &acctB,
			AmountMinor: 120000, Currency: "IDR", DestinationAmountMinor: &destAmount, DestinationCurrency: &destCur,
			OccurredAtUtc: "2026-12-01T10:00:00Z", Remark: "Transfer largest", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-01T10:00:00Z", UpdatedAtUtc: "2026-12-01T10:00:00Z",
		},
		{
			ID: "tx-d", SourceType: "manual", Kind: "expense", AmountMinor: 15000, Currency: "IDR",
			OccurredAtUtc: "2026-12-04T10:00:00Z", Remark: "Expense smallest newest", CategoryID: "cat-food",
			Reviewed: 0, CreatedAtUtc: "2026-12-04T10:00:00Z", UpdatedAtUtc: "2026-12-04T10:00:00Z",
		},
	}
	for _, tx := range seed {
		if err := gdb.Create(&tx).Error; err != nil {
			t.Fatalf("seed %s: %v", tx.ID, err)
		}
	}
}

func TestListTransactions_SortOrdersAndValidation(t *testing.T) {
	gdb := openDomainTestDB(t)
	seedSortFixture(t, gdb)

	cases := []struct {
		sort string
		want []string
	}{
		{sort: "", want: []string{"tx-d", "tx-a", "tx-b", "tx-c"}},
		{sort: "newest", want: []string{"tx-d", "tx-a", "tx-b", "tx-c"}},
		{sort: "oldest", want: []string{"tx-c", "tx-b", "tx-a", "tx-d"}},
		{sort: "amount_desc", want: []string{"tx-c", "tx-a", "tx-b", "tx-d"}},
		{sort: "amount_asc", want: []string{"tx-d", "tx-a", "tx-b", "tx-c"}},
	}
	for _, tc := range cases {
		res, err := ListTransactions(gdb, ListTransactionsParams{LedgerRange: "all", Sort: tc.sort})
		if err != nil {
			t.Fatalf("sort=%q returned error: %v", tc.sort, err)
		}
		got := make([]string, len(res.Items))
		for i, item := range res.Items {
			got[i] = item.ID
		}
		if len(got) != len(tc.want) {
			t.Fatalf("sort=%q len=%d want %d (%v)", tc.sort, len(got), len(tc.want), got)
		}
		for i := range tc.want {
			if got[i] != tc.want[i] {
				t.Fatalf("sort=%q order=%v want %v", tc.sort, got, tc.want)
			}
		}
	}

	paginationCases := []struct {
		sort      string
		wantPages [][]string
	}{
		{sort: "amount_desc", wantPages: [][]string{{"tx-c", "tx-a"}, {"tx-b", "tx-d"}}},
		{sort: "amount_asc", wantPages: [][]string{{"tx-d", "tx-a"}, {"tx-b", "tx-c"}}},
	}
	for _, tc := range paginationCases {
		for pageIndex, want := range tc.wantPages {
			res, err := ListTransactions(gdb, ListTransactionsParams{
				LedgerRange: "all", Sort: tc.sort, Page: pageIndex + 1, PageSize: 2,
			})
			if err != nil {
				t.Fatalf("sort=%s page=%d: %v", tc.sort, pageIndex+1, err)
			}
			got := make([]string, len(res.Items))
			for i, item := range res.Items {
				got[i] = item.ID
			}
			if len(got) != len(want) {
				t.Fatalf("sort=%s page=%d len=%d want %d (%v)", tc.sort, pageIndex+1, len(got), len(want), got)
			}
			for i := range want {
				if got[i] != want[i] {
					t.Fatalf("sort=%s page=%d order=%v want %v", tc.sort, pageIndex+1, got, want)
				}
			}
		}
	}

	_, err := ListTransactions(gdb, ListTransactionsParams{LedgerRange: "all", Sort: "amount"})
	requireValidationError(t, err)
}

func TestListTransactions_RejectsInvalidSortWithoutLocaleConfig(t *testing.T) {
	gdb := openDomainTestDB(t)
	if err := gdb.Exec(`UPDATE app_settings SET timezone = NULL, currency = NULL WHERE id = 1`).Error; err != nil {
		t.Fatalf("clear locale config: %v", err)
	}

	_, err := ListTransactions(gdb, ListTransactionsParams{Sort: "bogus"})
	requireValidationError(t, err)
}
