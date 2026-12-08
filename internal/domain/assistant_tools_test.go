package domain

import (
	"encoding/json"
	"fmt"
	"math"
	"testing"

	"portspendernote/internal/db"
)

func TestAssistantToolDefinitionsDeclareComparePeriodArguments(t *testing.T) {
	for _, tool := range AssistantToolDefinitions() {
		if tool.Function.Name == "compare_periods" {
			encoded, err := json.Marshal(tool)
			if err != nil {
				t.Fatal(err)
			}
			var schema struct {
				Function struct {
					Parameters struct {
						Required []string `json:"required"`
					} `json:"parameters"`
				} `json:"function"`
			}
			if err := json.Unmarshal(encoded, &schema); err != nil {
				t.Fatal(err)
			}
			want := map[string]bool{"fromA": true, "toA": true, "fromB": true, "toB": true}
			if len(schema.Function.Parameters.Required) != len(want) {
				t.Fatalf("compare_periods required arguments = %v, want %v", schema.Function.Parameters.Required, want)
			}
			for _, name := range schema.Function.Parameters.Required {
				if !want[name] {
					t.Fatalf("unexpected compare_periods required argument %q", name)
				}
				delete(want, name)
			}
			if len(want) > 0 {
				t.Fatalf("compare_periods required arguments missing: %v", want)
			}
			return
		}
	}
	t.Fatal("compare_periods tool definition missing")
}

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

	result, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{}`)
	if err != nil {
		t.Fatal(err)
	}
	totals, ok := result["totalsByCurrency"].(map[string]map[string]int64)
	if !ok {
		t.Fatalf("missing totalsByCurrency: %+v", result)
	}
	if got := totals["IDR"]; got["expenseMinor"] != 21000 || got["incomeMinor"] != 500 || got["netMinor"] != 20500 {
		t.Fatalf("unexpected full transaction totals: %+v", got)
	}
	if result["count"] != int64(7) {
		t.Fatalf("expected all 7 matching rows, got count=%v", result["count"])
	}
	preview, ok := result["items"].([]AssistantPreviewRow)
	if !ok || len(preview) != 5 {
		t.Fatalf("expected a 5-row preview independent of totals, got %+v", result["items"])
	}
	filtered, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{"minAmount":6000}`)
	if err != nil {
		t.Fatal(err)
	}
	filteredTotals := filtered["totalsByCurrency"].(map[string]map[string]int64)["IDR"]
	if filtered["count"] != int64(1) || filteredTotals["expenseMinor"] != 6000 ||
		filteredTotals["netMinor"] != 6000 {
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
	periodA := result["periodA"].(map[string]map[string]int64)["IDR"]
	periodB := result["periodB"].(map[string]map[string]int64)["IDR"]
	if periodA["expenseMinor"] != 3000 || periodA["incomeMinor"] != 5000 || periodA["netMinor"] != -2000 {
		t.Fatalf("unexpected period A totals: %+v", periodA)
	}
	if periodB["expenseMinor"] != 4000 || periodB["incomeMinor"] != 0 || periodB["netMinor"] != 4000 {
		t.Fatalf("unexpected period B totals: %+v", periodB)
	}
	rawDeltas, err := json.Marshal(result["categoryDeltas"])
	if err != nil {
		t.Fatal(err)
	}
	var deltas []struct {
		Currency            string `json:"currency"`
		Category            string `json:"category"`
		PeriodAExpenseMinor int64  `json:"periodAExpenseMinor"`
		PeriodBExpenseMinor int64  `json:"periodBExpenseMinor"`
		DeltaExpenseMinor   int64  `json:"deltaExpenseMinor"`
	}
	if err := json.Unmarshal(rawDeltas, &deltas); err != nil {
		t.Fatal(err)
	}
	if len(deltas) != 2 || deltas[0].Category != "Assistant Food" || deltas[0].PeriodAExpenseMinor != 1000 ||
		deltas[0].PeriodBExpenseMinor != 4000 || deltas[0].DeltaExpenseMinor != 3000 ||
		deltas[1].Category != "Assistant Housing" || deltas[1].DeltaExpenseMinor != -2000 {
		t.Fatalf("unexpected category deltas: %+v", deltas)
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
	categories := result["categories"].([]map[string]any)
	categoryFound, zeroUseFound := false, false
	for _, category := range categories {
		switch category["name"] {
		case "Assistant Cafe":
			categoryFound = category["count"] == int64(1) &&
				category["expenseTotalsByCurrency"].(map[string]int64)["IDR"] == 1250
		case "Assistant Unused":
			zeroUseFound = category["count"] == int64(0)
		}
	}
	if !categoryFound || !zeroUseFound {
		t.Fatalf("category counts or totals missing: %+v", categories)
	}
	tags := result["tags"].([]map[string]any)
	if len(tags) != 1 || tags[0]["name"] != "Coffee" || tags[0]["count"] != int64(1) ||
		tags[0]["expenseTotalsByCurrency"].(map[string]int64)["IDR"] != 1250 {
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
	recurring := result["recurringCharges"].([]map[string]any)
	if len(recurring) != 1 || recurring[0]["transactionCount"] != int64(2) ||
		recurring[0]["totalMinor"] != int64(2200) || recurring[0]["averageMinor"] != int64(1100) {
		t.Fatalf("recurring charge summary incorrect: %+v", recurring)
	}
	concentration := result["categoryConcentration"].([]map[string]any)
	foundCafe := false
	for _, category := range concentration {
		if category["category"] == "Assistant Cafe" {
			foundCafe = category["totalMinor"] == int64(2200) &&
				math.Abs(category["sharePercent"].(float64)-2200.0/7200.0*100) < 0.0001
		}
	}
	if !foundCafe {
		t.Fatalf("category concentration missing or incorrect: %+v", concentration)
	}
	cashflow := result["accountCashflow"].([]map[string]any)
	if len(cashflow) != 1 || cashflow[0]["account"] != "Daily account" ||
		cashflow[0]["netCashflowMinor"] != int64(-7200) {
		t.Fatalf("account cashflow incorrect: %+v", cashflow)
	}
	if len(result["topDescriptions"].([]map[string]any)) == 0 {
		t.Fatal("expected top spending descriptions")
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
	got := map[string]int64{}
	for _, row := range cashflows {
		got[row["account"].(string)] = row["netCashflowMinor"].(int64)
	}
	if got["Sending"] != -2400 || got["Receiving"] != 2400 {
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
	preview := result["items"].([]AssistantPreviewRow)
	if len(preview) != 1 || preview[0].ID != unreviewed.ID || preview[0].ID == reviewed.ID {
		t.Fatalf("unreviewed filter returned the wrong preview: %+v", preview)
	}
}
