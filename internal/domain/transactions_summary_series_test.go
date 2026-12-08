package domain

import (
	"testing"
	"time"

	"portspendernote/internal/db"
)

func findGroup(t *testing.T, rows []SpendingGroupRow, key string) SpendingGroupRow {
	t.Helper()
	for _, r := range rows {
		if r.Key == key {
			return r
		}
	}
	t.Fatalf("group %q not found in %+v", key, rows)
	return SpendingGroupRow{}
}

func TestMonthlySummary_NetBreakdownsAndSeries(t *testing.T) {
	gdb := openDomainTestDB(t)
	jakarta, err := LoadTimezone("Asia/Jakarta")
	if err != nil {
		t.Fatal(err)
	}
	localAt := func(year int, month time.Month, day, hour, min, sec int) string {
		return time.Date(year, month, day, hour, min, sec, 0, jakarta).UTC().Format(time.RFC3339)
	}

	dining, salary := "Dining", "Salary"
	for _, name := range []string{dining, salary} {
		if _, err := CreateCategory(gdb, CreateCategoryInput{Name: name, Icon: "Tag"}); err != nil {
			t.Fatal(err)
		}
	}
	friends, err := CreateTag(gdb, CreateTagInput{Name: "friends"})
	if err != nil {
		t.Fatal(err)
	}
	acct := seedTestAccount(t, gdb, "wallet", "Wallet", "IDR")
	card := seedTestAccount(t, gdb, "card", "Credit Card", "IDR")
	create := func(kind string, amount int64, at, category string, tags ...string) {
		t.Helper()
		cat := category
		if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
			Kind: kind, AmountMinor: amount, OccurredAtUtc: at, Remark: "x", Category: &cat, TagIDs: tags, AccountID: &acct,
		}); err != nil {
			t.Fatal(err)
		}
	}
	create("expense", 400_000, localAt(2026, time.November, 5, 10, 0, 0), dining, friends.ID)
	create("income", 300_000, localAt(2026, time.November, 6, 10, 0, 0), dining, friends.ID)
	create("income", 10_000_000, localAt(2026, time.November, 30, 23, 59, 59), salary)
	create("expense", 100, localAt(2026, time.June, 1, 0, 0, 0), dining)
	create("expense", 999, localAt(2026, time.May, 31, 23, 59, 59), dining)
	create("expense", 200_000, localAt(2026, time.September, 15, 10, 0, 0), dining)

	var cat db.Category
	if err := gdb.Where("name = ?", dining).First(&cat).Error; err != nil {
		t.Fatal(err)
	}
	if err := gdb.Create(&db.Transaction{
		ID: "foreign", Kind: "expense", AmountMinor: 5000, Currency: "USD", Remark: "f", SourceType: "manual",
		CategoryID: cat.ID, OccurredAtUtc: localAt(2026, time.November, 5, 10, 0, 0),
		CreatedAtUtc: localAt(2026, time.November, 5, 10, 0, 0), UpdatedAtUtc: localAt(2026, time.November, 5, 10, 0, 0),
	}).Error; err != nil {
		t.Fatal(err)
	}
	priorTransferAt := localAt(2026, time.October, 10, 10, 0, 0)
	priorPaymentMinor := int64(500_000)
	priorPaymentCur := "IDR"
	if err := gdb.Create(&db.Transaction{
		ID: "prior-card-payment", Kind: "transfer", AmountMinor: priorPaymentMinor, Currency: priorPaymentCur,
		Remark: "prior payment", SourceType: "manual", CategoryID: cat.ID, AccountID: &acct,
		DestinationAccountID: &card, DestinationAmountMinor: &priorPaymentMinor, DestinationCurrency: &priorPaymentCur,
		OccurredAtUtc: priorTransferAt, CreatedAtUtc: priorTransferAt, UpdatedAtUtc: priorTransferAt,
	}).Error; err != nil {
		t.Fatal(err)
	}

	s, err := GetFilteredMonthlySpendingSummary(gdb, "2026-11", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if s.CardPaymentsMinor != 0 || s.ForeignCardPaymentCount != 0 {
		t.Fatalf("prior-month card payment leaked into selected month: payments=%d foreign=%d", s.CardPaymentsMinor, s.ForeignCardPaymentCount)
	}

	d := findGroup(t, s.ByCategory, dining)
	if d.ExpenseMinor != 400_000 || d.IncomeMinor != 300_000 || d.NetMinor != 100_000 || d.ExpenseCount != 1 || d.IncomeCount != 1 {
		t.Fatalf("dining row = %+v", d)
	}
	if d.TotalMinor != 400_000 || d.Count != 1 {
		t.Fatalf("dining total should stay expense-only: %+v", d)
	}
	sal := findGroup(t, s.ByCategory, salary)
	if sal.ExpenseMinor != 0 || sal.IncomeMinor != 10_000_000 || sal.NetMinor != -10_000_000 || sal.IncomeCount != 1 {
		t.Fatalf("salary row = %+v", sal)
	}
	f := findGroup(t, s.ByTag, friends.ID)
	if f.ExpenseMinor != 400_000 || f.IncomeMinor != 300_000 || f.NetMinor != 100_000 {
		t.Fatalf("friends row = %+v", f)
	}
	u := findGroup(t, s.ByTag, "untagged")
	if u.ExpenseMinor != 0 || u.IncomeMinor != 10_000_000 {
		t.Fatalf("untagged row = %+v", u)
	}
	a := findGroup(t, s.ByAccount, acct)
	if a.ExpenseMinor != 400_000 || a.IncomeMinor != 10_300_000 || a.NetMinor != -9_900_000 {
		t.Fatalf("account row = %+v", a)
	}

	if len(s.DailySeries) != 30 {
		t.Fatalf("daily series len = %d", len(s.DailySeries))
	}
	if p := s.DailySeries[4]; p.Date != "2026-11-05" || p.ExpenseMinor != 400_000 || p.IncomeMinor != 0 {
		t.Fatalf("day 5 = %+v", p)
	}
	if p := s.DailySeries[5]; p.Date != "2026-11-06" || p.IncomeMinor != 300_000 || p.NetMinor != -300_000 {
		t.Fatalf("day 6 = %+v", p)
	}
	if p := s.DailySeries[29]; p.Date != "2026-11-30" || p.IncomeMinor != 10_000_000 {
		t.Fatalf("day 30 = %+v", p)
	}

	wantMonths := []string{"2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"}
	if len(s.MonthlyTrend) != 6 {
		t.Fatalf("trend len = %d", len(s.MonthlyTrend))
	}
	for i, m := range wantMonths {
		if s.MonthlyTrend[i].Month != m {
			t.Fatalf("trend[%d] = %+v, want %s", i, s.MonthlyTrend[i], m)
		}
	}
	if p := s.MonthlyTrend[0]; p.ExpenseMinor != 100 {
		t.Fatalf("june = %+v", p)
	}
	if p := s.MonthlyTrend[3]; p.ExpenseMinor != 200_000 {
		t.Fatalf("september = %+v", p)
	}
	if p := s.MonthlyTrend[5]; p.ExpenseMinor != 400_000 || p.IncomeMinor != 10_300_000 || p.NetMinor != -9_900_000 {
		t.Fatalf("november = %+v", p)
	}

	byTag, err := GetFilteredMonthlySpendingSummary(gdb, "2026-11", "", friends.ID)
	if err != nil {
		t.Fatal(err)
	}
	if p := byTag.MonthlyTrend[5]; p.ExpenseMinor != 400_000 || p.IncomeMinor != 300_000 {
		t.Fatalf("filtered november = %+v", p)
	}
	if p := byTag.MonthlyTrend[3]; p.ExpenseMinor != 0 {
		t.Fatalf("filtered september should be empty: %+v", p)
	}
	if p := byTag.DailySeries[29]; p.IncomeMinor != 0 {
		t.Fatalf("filtered day 30 should exclude salary: %+v", p)
	}
}

func TestMonthlySummary_EmptyMonthZeroFillsSeries(t *testing.T) {
	gdb := openDomainTestDB(t)
	s, err := GetFilteredMonthlySpendingSummary(gdb, "2024-02", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if len(s.DailySeries) != 29 || s.DailySeries[0].Date != "2024-02-01" || s.DailySeries[28].Date != "2024-02-29" {
		t.Fatalf("leap February series = %+v", s.DailySeries)
	}
	if len(s.MonthlyTrend) != 6 || s.MonthlyTrend[0].Month != "2023-09" || s.MonthlyTrend[5].Month != "2024-02" {
		t.Fatalf("trend = %+v", s.MonthlyTrend)
	}
	for _, p := range s.MonthlyTrend {
		if p.ExpenseMinor != 0 || p.IncomeMinor != 0 {
			t.Fatalf("expected zero trend, got %+v", p)
		}
	}
}

func TestMonthlySummary_DailyAverages(t *testing.T) {
	gdb := openDomainTestDB(t)
	jakarta, err := LoadTimezone("Asia/Jakarta")
	if err != nil {
		t.Fatal(err)
	}
	localAt := func(year int, month time.Month, day, hour, min, sec int) string {
		return time.Date(year, month, day, hour, min, sec, 0, jakarta).UTC().Format(time.RFC3339)
	}

	food, salary := "Coffee", "Bonus"
	for _, name := range []string{food, salary} {
		if _, err := CreateCategory(gdb, CreateCategoryInput{Name: name, Icon: "Tag"}); err != nil {
			t.Fatal(err)
		}
	}
	acct := seedTestAccount(t, gdb, "wallet", "Wallet", "IDR")
	create := func(kind string, amount int64, at, category string) {
		t.Helper()
		cat := category
		if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
			Kind: kind, AmountMinor: amount, OccurredAtUtc: at, Remark: "x", Category: &cat, AccountID: &acct,
		}); err != nil {
			t.Fatal(err)
		}
	}

	create("expense", 700, localAt(2026, time.December, 1, 9, 0, 0), food)
	create("expense", 1400, localAt(2026, time.December, 5, 12, 0, 0), food)
	create("expense", 9999, localAt(2026, time.December, 8, 10, 0, 0), food)
	create("income", 3500, localAt(2026, time.December, 2, 10, 0, 0), salary)
	create("expense", 3000, localAt(2026, time.November, 15, 10, 0, 0), food)

	nowDec8 := time.Date(2026, time.December, 8, 15, 0, 0, 0, jakarta)

	t.Run("mid-month current cycle", func(t *testing.T) {
		cur, err := getFilteredMonthlySpendingSummaryAt(gdb, "2026-12", "", "", nowDec8)
		if err != nil {
			t.Fatal(err)
		}
		if cur.SettledDays != 7 {
			t.Fatalf("cur.SettledDays = %d, want 7", cur.SettledDays)
		}
		if cur.DailyAvgExpenseMinor == nil || *cur.DailyAvgExpenseMinor != 300 {
			t.Fatalf("cur.DailyAvgExpenseMinor = %v, want 300", cur.DailyAvgExpenseMinor)
		}
		if cur.DailyAvgNetMinor == nil || *cur.DailyAvgNetMinor != -200 {
			t.Fatalf("cur.DailyAvgNetMinor = %v, want -200", cur.DailyAvgNetMinor)
		}
	})

	t.Run("active category filter", func(t *testing.T) {
		filtered, err := getFilteredMonthlySpendingSummaryAt(gdb, "2026-12", food, "", nowDec8)
		if err != nil {
			t.Fatal(err)
		}
		if filtered.SettledDays != 7 || filtered.DailyAvgExpenseMinor == nil || *filtered.DailyAvgExpenseMinor != 300 {
			t.Fatalf("filtered expense avg = %v (settled=%d), want 300 (7)", filtered.DailyAvgExpenseMinor, filtered.SettledDays)
		}
		if filtered.DailyAvgNetMinor == nil || *filtered.DailyAvgNetMinor != 300 {
			t.Fatalf("filtered net avg = %v, want 300", filtered.DailyAvgNetMinor)
		}
	})

	t.Run("day 1 of current cycle", func(t *testing.T) {
		nowDec1 := time.Date(2026, time.December, 1, 18, 0, 0, 0, jakarta)
		day1, err := getFilteredMonthlySpendingSummaryAt(gdb, "2026-12", "", "", nowDec1)
		if err != nil {
			t.Fatal(err)
		}
		if day1.SettledDays != 0 || day1.DailyAvgExpenseMinor != nil || day1.DailyAvgNetMinor != nil {
			t.Fatalf("day1 = settled:%d exp:%v net:%v, want 0/nil/nil", day1.SettledDays, day1.DailyAvgExpenseMinor, day1.DailyAvgNetMinor)
		}
	})

	t.Run("past cycle", func(t *testing.T) {
		past, err := getFilteredMonthlySpendingSummaryAt(gdb, "2026-11", "", "", nowDec8)
		if err != nil {
			t.Fatal(err)
		}
		if past.SettledDays != 30 || past.DailyAvgExpenseMinor == nil || *past.DailyAvgExpenseMinor != 100 || past.DailyAvgNetMinor == nil || *past.DailyAvgNetMinor != 100 {
			t.Fatalf("past = settled:%d exp:%v net:%v, want 30/100/100", past.SettledDays, past.DailyAvgExpenseMinor, past.DailyAvgNetMinor)
		}
	})

	t.Run("future cycle", func(t *testing.T) {
		future, err := getFilteredMonthlySpendingSummaryAt(gdb, "2027-01", "", "", nowDec8)
		if err != nil {
			t.Fatal(err)
		}
		if future.SettledDays != 0 || future.DailyAvgExpenseMinor != nil || future.DailyAvgNetMinor != nil {
			t.Fatalf("future = settled:%d exp:%v net:%v, want 0/nil/nil", future.SettledDays, future.DailyAvgExpenseMinor, future.DailyAvgNetMinor)
		}
	})
}
