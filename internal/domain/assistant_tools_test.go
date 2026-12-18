package domain

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"testing"
	"time"

	"cashnote/internal/db"
)

func TestExecuteQueryTransactionsReturnsExactCurrencyTotals(t *testing.T) {
	gdb := openDomainTestDB(t)
	for i := 1; i <= 6; i++ {
		if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
			AmountMinor: int64(i * 1000), OccurredAtUtc: "2026-11-21T08:00:00Z",
			Remark: "Expense",
		}); err != nil {
			t.Fatal(err)
		}
	}
	account, err := CreateAccount(gdb, CreateAccountInput{Name: "Income account", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		Kind: "income", AmountMinor: 500, OccurredAtUtc: "2026-11-22T08:00:00Z",
		Remark: "Salary", AccountID: &account.ID,
	}); err != nil {
		t.Fatal(err)
	}

	result, artifact, err := ExecuteAssistantTool(gdb, "query_transactions", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	assertNoMinorUnitKeys(t, result)
	totals, ok := result["totalsByCurrency"].(map[string]map[string]string)
	if !ok {
		t.Fatalf("missing totalsByCurrency: %+v", result)
	}
	if got := totals["IDR"]; got["expense"] != "IDR 21,000" || got["income"] != "IDR 500" || got["netSpending"] != "IDR 20,500" {
		t.Fatalf("unexpected full transaction totals: %+v", got)
	}
	if result["count"] != int64(7) {
		t.Fatalf("expected all 7 matching rows, got count=%v", result["count"])
	}
	if period := result["period"].(map[string]any); period["label"] != "all_time" {
		t.Fatalf("expected all-time period label, got %+v", period)
	}
	items, ok := result["items"].([]map[string]any)
	if !ok || len(items) != 5 {
		t.Fatalf("expected a 5-row preview independent of totals, got %+v", result["items"])
	}
	if len(artifact.PreviewRows) != 5 || artifact.PreviewRows[0].Amount <= 0 {
		t.Fatalf("artifact preview rows must keep minor-unit amounts for the UI: %+v", artifact.PreviewRows)
	}
	filtered, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{"minAmount":6000}`)
	if err != nil {
		t.Fatal(err)
	}
	filteredTotals := filtered["totalsByCurrency"].(map[string]map[string]string)["IDR"]
	if filtered["count"] != int64(1) || filteredTotals["expense"] != "IDR 6,000" ||
		filteredTotals["netSpending"] != "IDR 6,000" {
		t.Fatalf("transaction totals did not respect the amount filter: %+v", filtered)
	}
	zeroAmount, artifact, err := ExecuteAssistantTool(gdb, "query_transactions", `{"maxAmount":0}`)
	if err != nil {
		t.Fatal(err)
	}
	if zeroAmount["count"] != int64(0) || artifact.DeepLink != "/transactions?maxAmount=0" {
		t.Fatalf("zero amount filter was lost from results or deep link: result=%+v artifact=%+v", zeroAmount, artifact)
	}
}

func TestExecuteComparePeriodsRequiresDates(t *testing.T) {
	gdb, err := db.OpenDatabase(":memory:", false)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := ExecuteAssistantTool(gdb, "compare_periods", `{}`); err == nil {
		t.Fatal("expected missing date arguments to fail")
	}
}

func TestExecuteComparePeriodsReturnsNetAndCategoryDeltas(t *testing.T) {
	gdb := openDomainTestDB(t)
	food, err := CreateCategory(gdb, CreateCategoryInput{Name: "Assistant Food"})
	if err != nil {
		t.Fatal(err)
	}
	housing, err := CreateCategory(gdb, CreateCategoryInput{Name: "Assistant Housing"})
	if err != nil {
		t.Fatal(err)
	}
	account, err := CreateAccount(gdb, CreateAccountInput{Name: "Income account", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	accountID := account.ID
	destination, err := CreateAccount(gdb, CreateAccountInput{Name: "Transfer destination", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := ApplyTransfers(gdb, TransferInput{Action: "record", Items: []TransferItemInput{{
		Action: "record", RequestID: "00000000-0000-4000-8000-000000000001",
		AccountID: accountID, DestinationAccountID: destination.ID,
		AmountMinor: 90000, DestinationAmountMinor: 90000,
		OccurredAtUtc: "2026-11-15T12:00:00Z",
	}}}); err != nil {
		t.Fatal(err)
	}
	for _, input := range []CreateManualTransactionInput{
		{AmountMinor: 1000, OccurredAtUtc: "2026-11-10T12:00:00Z", Remark: "Cafe", Category: &food.Name},
		{AmountMinor: 2000, OccurredAtUtc: "2026-11-11T12:00:00Z", Remark: "Rent", Category: &housing.Name},
		{AmountMinor: 4000, OccurredAtUtc: "2026-12-10T12:00:00Z", Remark: "Lunch", Category: &food.Name},
		{Kind: "income", AmountMinor: 5000, OccurredAtUtc: "2026-11-12T12:00:00Z", Remark: "Salary", AccountID: &accountID},
	} {
		if _, err := CreateManualTransaction(gdb, input); err != nil {
			t.Fatal(err)
		}
	}

	result, _, err := ExecuteAssistantTool(gdb, "compare_periods",
		`{"fromA":"2026-11-01","toA":"2026-11-30","fromB":"2026-12-01","toB":"2026-12-31"}`)
	if err != nil {
		t.Fatal(err)
	}
	assertNoMinorUnitKeys(t, result)
	periodA := result["periodA"].(map[string]any)["totals"].(map[string]map[string]string)["IDR"]
	periodB := result["periodB"].(map[string]any)["totals"].(map[string]map[string]string)["IDR"]
	if periodA["expense"] != "IDR 3,000" || periodA["income"] != "IDR 5,000" || periodA["netSpending"] != "IDR -2,000" {
		t.Fatalf("unexpected period A totals: %+v", periodA)
	}
	if periodB["expense"] != "IDR 4,000" || periodB["income"] != "IDR 0" || periodB["netSpending"] != "IDR 4,000" {
		t.Fatalf("unexpected period B totals: %+v", periodB)
	}
	rawDeltas, err := json.Marshal(result["categoryDeltas"])
	if err != nil {
		t.Fatal(err)
	}
	var deltas []struct {
		Currency       string `json:"currency"`
		Category       string `json:"category"`
		PeriodAExpense string `json:"periodAExpense"`
		PeriodBExpense string `json:"periodBExpense"`
		DeltaExpense   string `json:"deltaExpense"`
	}
	if err := json.Unmarshal(rawDeltas, &deltas); err != nil {
		t.Fatal(err)
	}
	if len(deltas) != 2 || deltas[0].Category != "Assistant Food" || deltas[0].PeriodAExpense != "IDR 1,000" ||
		deltas[0].PeriodBExpense != "IDR 4,000" || deltas[0].DeltaExpense != "IDR 3,000" ||
		deltas[1].Category != "Assistant Housing" || deltas[1].DeltaExpense != "IDR -2,000" {
		t.Fatalf("unexpected category deltas: %+v", deltas)
	}
}

func TestExecuteComparePeriodsReturnsInclusiveDaysAndDailyAverages(t *testing.T) {
	gdb := openDomainTestDB(t)
	account, err := CreateAccount(gdb, CreateAccountInput{Name: "Payroll", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range []CreateManualTransactionInput{
		{AmountMinor: 30000, OccurredAtUtc: "2025-11-10T05:00:00Z", Remark: "Groceries"},
		{Kind: "income", AmountMinor: 3000, OccurredAtUtc: "2025-11-12T05:00:00Z", Remark: "Refund", AccountID: &account.ID},
		{AmountMinor: 6000, OccurredAtUtc: "2025-12-01T05:00:00Z", Remark: "Fuel"},
		{AmountMinor: 10000, OccurredAtUtc: "2025-12-08T05:00:00Z", Remark: "Dinner"},
		{AmountMinor: 99000, OccurredAtUtc: "2025-12-08T17:30:00Z", Remark: "Late"},
	} {
		if _, err := CreateManualTransaction(gdb, input); err != nil {
			t.Fatal(err)
		}
	}

	result, _, err := ExecuteAssistantTool(gdb, "compare_periods",
		`{"fromA":"2025-11-01","toA":"2025-11-30","fromB":"2025-12-01","toB":"2025-12-08"}`)
	if err != nil {
		t.Fatal(err)
	}
	assertNoMinorUnitKeys(t, result)
	periodA := result["periodA"].(map[string]any)
	periodB := result["periodB"].(map[string]any)
	if periodA["days"] != 30 || periodB["days"] != 8 {
		t.Fatalf("expected 30 and 8 inclusive days, got %v and %v", periodA["days"], periodB["days"])
	}
	totalsA := periodA["totals"].(map[string]map[string]string)["IDR"]
	totalsB := periodB["totals"].(map[string]map[string]string)["IDR"]
	if totalsA["expense"] != "IDR 30,000" || totalsB["expense"] != "IDR 16,000" {
		t.Fatalf("date bounds must be inclusive of the last day only: A=%+v B=%+v", totalsA, totalsB)
	}
	avgA := periodA["dailyAverage"].(map[string]map[string]string)["IDR"]
	avgB := periodB["dailyAverage"].(map[string]map[string]string)["IDR"]
	if avgA["expense"] != "IDR 1,000" || avgA["income"] != "IDR 100" || avgA["netSpending"] != "IDR 900" {
		t.Fatalf("unexpected period A daily averages: %+v", avgA)
	}
	if avgB["expense"] != "IDR 2,000" || avgB["income"] != "IDR 0" || avgB["netSpending"] != "IDR 2,000" {
		t.Fatalf("unexpected period B daily averages: %+v", avgB)
	}
}

func TestExecuteComparePeriodsResolvesMonthPresets(t *testing.T) {
	gdb := openDomainTestDB(t)
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 7000, OccurredAtUtc: jakartaMonthDay(t, -1, 10), Remark: "Books",
	}); err != nil {
		t.Fatal(err)
	}
	result, _, err := ExecuteAssistantTool(gdb, "compare_periods", `{"periodA":"last_month","periodB":"this_month"}`)
	if err != nil {
		t.Fatal(err)
	}
	loc, _ := time.LoadLocation("Asia/Jakarta")
	now := time.Now().In(loc)
	lastMonthStart := time.Date(now.Year(), now.Month()-1, 1, 0, 0, 0, 0, time.UTC)
	lastMonthEnd := lastMonthStart.AddDate(0, 1, -1)
	periodA := result["periodA"].(map[string]any)
	periodB := result["periodB"].(map[string]any)
	if periodA["from"] != lastMonthStart.Format(time.DateOnly) || periodA["to"] != lastMonthEnd.Format(time.DateOnly) ||
		periodA["days"] != lastMonthEnd.Day() {
		t.Fatalf("last_month resolved incorrectly: %+v", periodA)
	}
	if periodA["totals"].(map[string]map[string]string)["IDR"]["expense"] != "IDR 7,000" {
		t.Fatalf("last_month totals missing: %+v", periodA)
	}
	if periodB["from"] != now.Format("2006-01")+"-01" || periodB["days"] != now.Day() {
		t.Fatalf("this_month resolved incorrectly: %+v (today %s)", periodB, now.Format(time.DateOnly))
	}
	if _, _, err := ExecuteAssistantTool(gdb, "compare_periods", `{"periodA":"last_month"}`); err == nil {
		t.Fatal("expected a missing second period to fail")
	}
}

func TestExecuteCategoryAndTagUsageReturnsTotalsAndUnclassifiedLinks(t *testing.T) {
	gdb := openDomainTestDB(t)
	cafe, err := CreateCategory(gdb, CreateCategoryInput{Name: "Assistant Cafe"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = CreateCategory(gdb, CreateCategoryInput{Name: "Assistant Unused"})
	if err != nil {
		t.Fatal(err)
	}
	tag, err := CreateTag(gdb, CreateTagInput{Name: "Coffee"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 1250, OccurredAtUtc: "2026-11-20T08:00:00Z",
		Remark: "Cafe visit", Category: &cafe.Name, TagIDs: []string{tag.ID},
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 800, OccurredAtUtc: "2026-11-21T08:00:00Z", Remark: "Unsorted",
	}); err != nil {
		t.Fatal(err)
	}

	result, _, err := ExecuteAssistantTool(gdb, "category_and_tag_usage", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	assertNoMinorUnitKeys(t, result)
	if period := result["period"].(map[string]any); period["label"] != "all_time" {
		t.Fatalf("expected all-time period label, got %+v", period)
	}
	categories := result["categories"].([]map[string]any)
	categoryFound, zeroUseFound := false, false
	for _, category := range categories {
		switch category["name"] {
		case "Assistant Cafe":
			categoryFound = category["count"] == int64(1) &&
				category["expenseTotalsByCurrency"].(map[string]string)["IDR"] == "IDR 1,250"
		case "Assistant Unused":
			zeroUseFound = category["count"] == int64(0)
		}
	}
	if !categoryFound || !zeroUseFound {
		t.Fatalf("category counts or totals missing: %+v", categories)
	}
	tags := result["tags"].([]map[string]any)
	if len(tags) != 1 || tags[0]["name"] != "Coffee" || tags[0]["count"] != int64(1) ||
		tags[0]["expenseTotalsByCurrency"].(map[string]string)["IDR"] != "IDR 1,250" {
		t.Fatalf("tag count or totals missing: %+v", tags)
	}
	untagged := result["untagged"].(map[string]any)
	uncategorizedResult := result["uncategorized"].(map[string]any)
	if untagged["count"] != int64(1) || untagged["deepLink"] != "/transactions?untagged=true" {
		t.Fatalf("untagged count or link incorrect: %+v", untagged)
	}
	if uncategorizedResult["count"] != int64(0) || uncategorizedResult["deepLink"] != "/transactions?uncategorized=true" {
		t.Fatalf("uncategorized count or link incorrect: %+v", uncategorizedResult)
	}
}

func TestExecuteCategoryAndTagUsageScopesToDateRange(t *testing.T) {
	gdb := openDomainTestDB(t)
	cafe, err := CreateCategory(gdb, CreateCategoryInput{Name: "Assistant Cafe"})
	if err != nil {
		t.Fatal(err)
	}
	tag, err := CreateTag(gdb, CreateTagInput{Name: "Coffee"})
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range []CreateManualTransactionInput{
		{AmountMinor: 1250, OccurredAtUtc: "2026-11-20T08:00:00Z", Remark: "Cafe visit", Category: &cafe.Name, TagIDs: []string{tag.ID}},
		{AmountMinor: 3000, OccurredAtUtc: "2026-10-05T08:00:00Z", Remark: "Old cafe", Category: &cafe.Name, TagIDs: []string{tag.ID}},
		{AmountMinor: 800, OccurredAtUtc: "2026-11-21T08:00:00Z", Remark: "Unsorted"},
		{AmountMinor: 900, OccurredAtUtc: "2026-10-06T08:00:00Z", Remark: "Old unsorted"},
	} {
		if _, err := CreateManualTransaction(gdb, input); err != nil {
			t.Fatal(err)
		}
	}

	result, _, err := ExecuteAssistantTool(gdb, "category_and_tag_usage", `{"from":"2026-11-01","to":"2026-11-30"}`)
	if err != nil {
		t.Fatal(err)
	}
	assertNoMinorUnitKeys(t, result)
	if period := result["period"].(map[string]any); period["from"] != "2026-11-01" || period["to"] != "2026-11-30" {
		t.Fatalf("expected applied period bounds, got %+v", period)
	}
	var cafeRow map[string]any
	for _, category := range result["categories"].([]map[string]any) {
		if category["name"] == "Assistant Cafe" {
			cafeRow = category
		}
	}
	if cafeRow == nil || cafeRow["count"] != int64(1) ||
		cafeRow["expenseTotalsByCurrency"].(map[string]string)["IDR"] != "IDR 1,250" {
		t.Fatalf("category usage was not scoped to the range: %+v", cafeRow)
	}
	tags := result["tags"].([]map[string]any)
	if len(tags) != 1 || tags[0]["count"] != int64(1) ||
		tags[0]["expenseTotalsByCurrency"].(map[string]string)["IDR"] != "IDR 1,250" {
		t.Fatalf("tag usage was not scoped to the range: %+v", tags)
	}
	untagged := result["untagged"].(map[string]any)
	if untagged["count"] != int64(1) || untagged["deepLink"] != "/transactions?from=2026-11-01&to=2026-11-30&untagged=true" {
		t.Fatalf("untagged count or link not scoped: %+v", untagged)
	}
}

func TestExecuteSpendingDriversReturnsRecurringConcentrationAndCashflow(t *testing.T) {
	gdb := openDomainTestDB(t)
	cafe, err := CreateCategory(gdb, CreateCategoryInput{Name: "Assistant Cafe"})
	if err != nil {
		t.Fatal(err)
	}
	account, err := CreateAccount(gdb, CreateAccountInput{Name: "Daily account", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	accountID := account.ID
	for _, input := range []CreateManualTransactionInput{
		{AmountMinor: 1000, OccurredAtUtc: "2026-11-01T08:00:00Z", Remark: "Coffee shop", Category: &cafe.Name, AccountID: &accountID},
		{AmountMinor: 1200, OccurredAtUtc: "2026-11-15T08:00:00Z", Remark: "Coffee Shop", Category: &cafe.Name, AccountID: &accountID},
		{AmountMinor: 5000, OccurredAtUtc: "2026-11-20T08:00:00Z", Remark: "Rent", AccountID: &accountID},
	} {
		if _, err := CreateManualTransaction(gdb, input); err != nil {
			t.Fatal(err)
		}
	}

	result, _, err := ExecuteAssistantTool(gdb, "spending_drivers", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	assertNoMinorUnitKeys(t, result)
	if period := result["period"].(map[string]any); period["label"] != "all_time" {
		t.Fatalf("expected all-time period label, got %+v", period)
	}
	recurring := result["recurringCharges"].([]map[string]any)
	if len(recurring) != 1 || recurring[0]["transactionCount"] != int64(2) ||
		recurring[0]["total"] != "IDR 2,200" || recurring[0]["average"] != "IDR 1,100" {
		t.Fatalf("recurring charge summary incorrect: %+v", recurring)
	}
	concentration := result["categoryConcentration"].([]map[string]any)
	foundCafe := false
	for _, category := range concentration {
		if category["category"] == "Assistant Cafe" {
			foundCafe = category["total"] == "IDR 2,200" &&
				math.Abs(category["sharePercent"].(float64)-2200.0/7200.0*100) < 0.0001
		}
	}
	if !foundCafe {
		t.Fatalf("category concentration missing or incorrect: %+v", concentration)
	}
	cashflow := result["accountCashflow"].([]map[string]any)
	if len(cashflow) != 1 || cashflow[0]["account"] != "Daily account" ||
		cashflow[0]["netCashflow"] != "IDR -7,200" {
		t.Fatalf("account cashflow incorrect: %+v", cashflow)
	}
	if len(result["topDescriptions"].([]map[string]any)) == 0 {
		t.Fatal("expected top spending descriptions")
	}
}

func TestExecuteSpendingDriversScopesToPeriodPreset(t *testing.T) {
	gdb := openDomainTestDB(t)
	account, err := CreateAccount(gdb, CreateAccountInput{Name: "Daily account", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range []CreateManualTransactionInput{
		{AmountMinor: 1000, OccurredAtUtc: jakartaMonthDay(t, 0, 1), Remark: "Coffee", AccountID: &account.ID},
		{AmountMinor: 1500, OccurredAtUtc: jakartaMonthDay(t, 0, 1), Remark: "coffee", AccountID: &account.ID},
		{AmountMinor: 80000, OccurredAtUtc: jakartaMonthDay(t, -1, 20), Remark: "Coffee", AccountID: &account.ID},
		{AmountMinor: 50000, OccurredAtUtc: jakartaMonthDay(t, -1, 21), Remark: "Laptop", AccountID: &account.ID},
	} {
		if _, err := CreateManualTransaction(gdb, input); err != nil {
			t.Fatal(err)
		}
	}

	result, _, err := ExecuteAssistantTool(gdb, "spending_drivers", `{"period":"this_month"}`)
	if err != nil {
		t.Fatal(err)
	}
	assertNoMinorUnitKeys(t, result)
	period := result["period"].(map[string]any)
	if period["from"] != jakartaMonthDay(t, 0, 1)[:8]+"01" || period["to"] == nil {
		t.Fatalf("expected the current month bounds, got %+v", period)
	}
	for _, row := range result["topDescriptions"].([]map[string]any) {
		if row["remark"] == "Laptop" {
			t.Fatalf("prior-month spending leaked into the current month: %+v", row)
		}
	}
	recurring := result["recurringCharges"].([]map[string]any)
	if len(recurring) != 1 || recurring[0]["total"] != "IDR 2,500" {
		t.Fatalf("recurring charges were not scoped to the month: %+v", recurring)
	}
	concentration := result["categoryConcentration"].([]map[string]any)
	if len(concentration) != 1 || concentration[0]["total"] != "IDR 2,500" || concentration[0]["sharePercent"] != 100.0 {
		t.Fatalf("category concentration was not scoped to the month: %+v", concentration)
	}
	cashflow := result["accountCashflow"].([]map[string]any)
	if len(cashflow) != 1 || cashflow[0]["netCashflow"] != "IDR -2,500" {
		t.Fatalf("account cashflow was not scoped to the month: %+v", cashflow)
	}
}

func TestExecuteSpendingDriversLimitsTopDescriptions(t *testing.T) {
	gdb := openDomainTestDB(t)
	for amount := 1; amount <= 12; amount++ {
		if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
			AmountMinor: int64(amount * 100), OccurredAtUtc: "2026-11-20T08:00:00Z",
			Remark: fmt.Sprintf("Expense %02d", amount),
		}); err != nil {
			t.Fatal(err)
		}
	}

	result, _, err := ExecuteAssistantTool(gdb, "spending_drivers", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	descriptions := result["topDescriptions"].([]map[string]any)
	if len(descriptions) != 10 ||
		descriptions[0]["remark"] != "Expense 12" ||
		descriptions[9]["remark"] != "Expense 03" {
		t.Fatalf("unexpected top descriptions: %+v", descriptions)
	}
}

func TestExecuteSpendingDriversUsesAccountMovementSignsForTransfers(t *testing.T) {
	gdb := openDomainTestDB(t)
	source, err := CreateAccount(gdb, CreateAccountInput{Name: "Sending", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	destination, err := CreateAccount(gdb, CreateAccountInput{Name: "Receiving", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	_, err = ApplyTransfers(gdb, TransferInput{Action: "record", Items: []TransferItemInput{{
		RequestID: "00000000-0000-4000-8000-000000000002",
		AccountID: source.ID, DestinationAccountID: destination.ID,
		AmountMinor: 2400, DestinationAmountMinor: 2400,
		OccurredAtUtc: "2026-11-20T08:00:00Z",
	}}})
	if err != nil {
		t.Fatal(err)
	}

	result, _, err := ExecuteAssistantTool(gdb, "spending_drivers", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	cashflows := result["accountCashflow"].([]map[string]any)
	got := map[string]string{}
	for _, row := range cashflows {
		got[row["account"].(string)] = row["netCashflow"].(string)
	}
	if got["Sending"] != "IDR -2,400" || got["Receiving"] != "IDR 2,400" {
		t.Fatalf("transfer cashflow signs are incorrect: %+v", cashflows)
	}
}

func TestExecuteQueryTransactionsIncludesUnreviewedFilterAndLink(t *testing.T) {
	gdb := openDomainTestDB(t)
	reviewed, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 1000, OccurredAtUtc: "2026-11-20T08:00:00Z", Remark: "Reviewed",
	})
	if err != nil {
		t.Fatal(err)
	}
	unreviewed, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 2000, OccurredAtUtc: "2026-11-21T08:00:00Z", Remark: "Unreviewed",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := gdb.Model(&db.Transaction{}).Where("id = ?", unreviewed.ID).Update("reviewed", 0).Error; err != nil {
		t.Fatal(err)
	}

	result, artifact, err := ExecuteAssistantTool(gdb, "query_transactions", `{"unreviewed":true}`)
	if err != nil {
		t.Fatal(err)
	}
	if result["count"] != int64(1) || artifact.DeepLink != "/transactions?unreviewed=true" {
		t.Fatalf("unreviewed filter or deep link mismatch: result=%+v artifact=%+v", result, artifact)
	}
	preview := artifact.PreviewRows
	if len(preview) != 1 || preview[0].ID != unreviewed.ID || preview[0].ID == reviewed.ID {
		t.Fatalf("unreviewed filter returned the wrong preview: %+v", preview)
	}
}

func assertNoMinorUnitKeys(t *testing.T, payload map[string]any) {
	t.Helper()
	raw, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(strings.ToLower(string(raw)), "minor") {
		t.Fatalf("assistant payload leaks minor-unit fields: %s", raw)
	}
}

func jakartaMonthDay(t *testing.T, monthOffset, day int) string {
	t.Helper()
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().In(loc)
	return ToUtcIsoSeconds(time.Date(now.Year(), now.Month()+time.Month(monthOffset), day, 12, 0, 0, 0, loc))
}

func TestExecuteQueryTransactionsResolvesPeriodPresetAndCaseInsensitiveCategory(t *testing.T) {
	gdb := openDomainTestDB(t)
	housing := "Housing"
	for _, input := range []CreateManualTransactionInput{
		{AmountMinor: 150000, OccurredAtUtc: jakartaMonthDay(t, 0, 1), Remark: "Rent", Category: &housing},
		{AmountMinor: 90000, OccurredAtUtc: jakartaMonthDay(t, -1, 15), Remark: "Old rent", Category: &housing},
		{AmountMinor: 5000, OccurredAtUtc: jakartaMonthDay(t, 0, 1), Remark: "Snack"},
	} {
		if _, err := CreateManualTransaction(gdb, input); err != nil {
			t.Fatal(err)
		}
	}

	result, artifact, err := ExecuteAssistantTool(gdb, "query_transactions", `{"period":"this_month","category":"housing"}`)
	if err != nil {
		t.Fatal(err)
	}
	assertNoMinorUnitKeys(t, result)
	if result["count"] != int64(1) {
		t.Fatalf("expected only the current-month Housing row, got %+v", result)
	}
	totals := result["totalsByCurrency"].(map[string]map[string]string)["IDR"]
	if totals["expense"] != "IDR 150,000" {
		t.Fatalf("unexpected formatted totals: %+v", totals)
	}
	items := result["items"].([]map[string]any)
	if len(items) != 1 || items[0]["amount"] != "IDR 150,000" || items[0]["category"] != "Housing" {
		t.Fatalf("unexpected formatted items: %+v", items)
	}
	period := result["period"].(map[string]any)
	thisMonthStart := jakartaMonthDay(t, 0, 1)[:8] + "01"
	if period["from"] != thisMonthStart || period["to"] == nil {
		t.Fatalf("expected the applied period to start on %s, got %+v", thisMonthStart, period)
	}
	if !strings.Contains(artifact.DeepLink, "category=Housing") || !strings.Contains(artifact.DeepLink, "from="+thisMonthStart) {
		t.Fatalf("deep link should use the canonical category and resolved dates: %s", artifact.DeepLink)
	}
}

func TestExecuteQueryTransactionsRejectsUnknownPeriod(t *testing.T) {
	gdb := openDomainTestDB(t)
	if _, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{"period":"next_decade"}`); err == nil {
		t.Fatal("expected an unknown period preset to fail validation")
	}
}

func TestExecuteQueryTransactionsFiltersByAccountNameOrID(t *testing.T) {
	gdb := openDomainTestDB(t)
	checking, err := CreateAccount(gdb, CreateAccountInput{Name: "Checking", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	savings, err := CreateAccount(gdb, CreateAccountInput{Name: "Savings", Type: "debit_card"})
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range []CreateManualTransactionInput{
		{AmountMinor: 1000, OccurredAtUtc: "2026-11-20T08:00:00Z", Remark: "Groceries", AccountID: &checking.ID},
		{AmountMinor: 2000, OccurredAtUtc: "2026-11-21T08:00:00Z", Remark: "Fuel", AccountID: &checking.ID},
		{AmountMinor: 3000, OccurredAtUtc: "2026-11-22T08:00:00Z", Remark: "Gift", AccountID: &savings.ID},
	} {
		if _, err := CreateManualTransaction(gdb, input); err != nil {
			t.Fatal(err)
		}
	}

	byName, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{"account":"checking"}`)
	if err != nil {
		t.Fatal(err)
	}
	if byName["count"] != int64(2) ||
		byName["totalsByCurrency"].(map[string]map[string]string)["IDR"]["expense"] != "IDR 3,000" {
		t.Fatalf("account name filter returned wrong rows: %+v", byName)
	}
	byID, _, err := ExecuteAssistantTool(gdb, "query_transactions", fmt.Sprintf(`{"accountId":%q}`, savings.ID))
	if err != nil {
		t.Fatal(err)
	}
	if byID["count"] != int64(1) {
		t.Fatalf("accountId filter should still work for non-LLM callers: %+v", byID)
	}
	if _, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{"account":"Brokerage"}`); err == nil {
		t.Fatal("expected an unknown account name to fail with a clear error")
	}
}

func TestExecuteQueryTransactionsMatchesTagCaseInsensitively(t *testing.T) {
	gdb := openDomainTestDB(t)
	tag, err := CreateTag(gdb, CreateTagInput{Name: "Travel"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 4000, OccurredAtUtc: "2026-11-20T08:00:00Z", Remark: "Train", TagIDs: []string{tag.ID},
	}); err != nil {
		t.Fatal(err)
	}
	result, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{"tag":"TRAVEL"}`)
	if err != nil {
		t.Fatal(err)
	}
	if result["count"] != int64(1) {
		t.Fatalf("tag filter should match case-insensitively: %+v", result)
	}
}

func TestFormatMinorAmountUsesCurrencyDecimals(t *testing.T) {
	cases := []struct {
		minor       int64
		currency    string
		thousandSep string
		decimalSep  string
		want        string
	}{
		{150000, "IDR", ",", ".", "IDR 150,000"},
		{-2000, "IDR", ",", ".", "IDR -2,000"},
		{0, "IDR", ",", ".", "IDR 0"},
		{4250, "USD", ",", ".", "USD 42.50"},
		{-123456705, "USD", ",", ".", "USD -1,234,567.05"},
		{5, "USD", ",", ".", "USD 0.05"},
		{1500, "JPY", ",", ".", "JPY 1,500"},
		{10000, "IDR", " ", ".", "IDR 10 000"},
		{-10000, "IDR", " ", ".", "IDR -10 000"},
		{1000050, "USD", ".", ",", "USD 10.000,50"},
		{-1000050, "USD", ".", ",", "USD -10.000,50"},
		{10000, "IDR", "", ".", "IDR 10000"},
		{-10000, "IDR", "", ".", "IDR -10000"},
		{1000050, "USD", "", ".", "USD 10000.50"},
	}
	for _, tc := range cases {
		if got := formatMinorAmount(tc.minor, tc.currency, tc.thousandSep, tc.decimalSep); got != tc.want {
			t.Errorf("formatMinorAmount(%d, %s, %q, %q) = %q, want %q", tc.minor, tc.currency, tc.thousandSep, tc.decimalSep, got, tc.want)
		}
	}
}

func TestExecuteAssistantToolsUseSavedNumberFormat(t *testing.T) {
	gdb := openDomainTestDB(t)
	if err := gdb.Model(&db.AppSetting{}).Where("id = 1").Updates(map[string]any{
		"thousand_separator": ".",
		"decimal_separator":  ",",
	}).Error; err != nil {
		t.Fatal(err)
	}
	cafe, err := CreateCategory(gdb, CreateCategoryInput{Name: "Dining"})
	if err != nil {
		t.Fatal(err)
	}
	for _, input := range []CreateManualTransactionInput{
		{AmountMinor: 10000, OccurredAtUtc: "2026-11-10T08:00:00Z", Remark: "Coffee", Category: &cafe.Name},
		{AmountMinor: 25000, OccurredAtUtc: "2026-12-10T08:00:00Z", Remark: "Coffee", Category: &cafe.Name},
	} {
		if _, err := CreateManualTransaction(gdb, input); err != nil {
			t.Fatal(err)
		}
	}

	queryRes, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	queryTotals := queryRes["totalsByCurrency"].(map[string]map[string]string)["IDR"]
	if queryTotals["expense"] != "IDR 35.000" {
		t.Fatalf("expected dot-grouped query total, got %+v", queryTotals)
	}

	compareRes, _, err := ExecuteAssistantTool(gdb, "compare_periods",
		`{"fromA":"2026-11-01","toA":"2026-11-30","fromB":"2026-12-01","toB":"2026-12-31"}`)
	if err != nil {
		t.Fatal(err)
	}
	periodATotals := compareRes["periodA"].(map[string]any)["totals"].(map[string]map[string]string)["IDR"]
	if periodATotals["expense"] != "IDR 10.000" {
		t.Fatalf("expected dot-grouped compare total, got %+v", periodATotals)
	}

	usageRes, _, err := ExecuteAssistantTool(gdb, "category_and_tag_usage", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	foundDining := false
	for _, cat := range usageRes["categories"].([]map[string]any) {
		if cat["name"] == "Dining" {
			foundDining = cat["expenseTotalsByCurrency"].(map[string]string)["IDR"] == "IDR 35.000"
		}
	}
	if !foundDining {
		t.Fatalf("expected dot-grouped category usage total, got %+v", usageRes["categories"])
	}

	driversRes, _, err := ExecuteAssistantTool(gdb, "spending_drivers", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	recurring := driversRes["recurringCharges"].([]map[string]any)
	if len(recurring) != 1 || recurring[0]["total"] != "IDR 35.000" || recurring[0]["average"] != "IDR 17.500" {
		t.Fatalf("expected dot-grouped spending drivers totals, got %+v", recurring)
	}
	for name, result := range map[string]map[string]any{
		"query_transactions":     queryRes,
		"compare_periods":        compareRes,
		"category_and_tag_usage": usageRes,
		"spending_drivers":       driversRes,
	} {
		format, ok := result["numberFormat"].(map[string]string)
		if !ok || format["thousandSeparator"] != "." || format["decimalSeparator"] != "," {
			t.Errorf("%s did not describe its amount format: %v", name, result["numberFormat"])
		}
	}
}
