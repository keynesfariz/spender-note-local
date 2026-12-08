package domain

import (
	"testing"

	"portspendernote/internal/db"
)

func TestAssistantToolDefinitionsDeclareComparePeriodArguments(t *testing.T) {
	for _, tool := range AssistantToolDefinitions() {
		if tool.Function.Name == "compare_periods" {
			required, ok := tool.Function.Parameters["required"].([]string)
			if !ok || len(required) != 4 {
				t.Fatalf("compare_periods required arguments missing: %+v", tool.Function.Parameters)
			}
			return
		}
	}
	t.Fatal("compare_periods tool definition missing")
}

func TestExecuteQueryTransactionsReturnsExactCurrencyTotals(t *testing.T) {
	gdb := openDomainTestDB(t)
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 1000, OccurredAtUtc: "2026-11-21T08:00:00Z",
		Remark: "Coffee",
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := CreateManualTransaction(gdb, CreateManualTransactionInput{
		AmountMinor: 2500, OccurredAtUtc: "2026-11-22T08:00:00Z",
		Remark: "Lunch",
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
	totalExpense := int64(0)
	for _, currencyTotals := range totals {
		totalExpense += currencyTotals["expenseMinor"]
	}
	if totalExpense != 3500 {
		t.Fatalf("expected exact expense total 3500, got %+v", totals)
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
