package domain

import (
	"encoding/json"
	"net/url"
	"strconv"

	"gorm.io/gorm"

	"portspendernote/internal/llm"
)

type AssistantToolArtifact struct {
	ToolSummary string                `json:"toolSummary"`
	DeepLink    string                `json:"deepLink,omitempty"`
	PreviewRows []AssistantPreviewRow `json:"previewRows,omitempty"`
	TotalCount  int64                 `json:"totalCount,omitempty"`
}

type AssistantPreviewRow struct {
	ID       string `json:"id"`
	Remark   string `json:"remark"`
	Amount   int64  `json:"amountMinor"`
	Currency string `json:"currency"`
	Occurred string `json:"occurredAtUtc"`
	Category string `json:"category"`
}

func AssistantToolDefinitions() []llm.ToolDefinition {
	object := map[string]any{"type": "object"}
	return []llm.ToolDefinition{
		{Type: "function", Function: llm.ToolFunction{Name: "query_transactions", Description: "List and summarize transactions with curated filters.", Parameters: object}},
		{Type: "function", Function: llm.ToolFunction{Name: "compare_periods", Description: "Compare spending and income between two date ranges.", Parameters: object}},
		{Type: "function", Function: llm.ToolFunction{Name: "category_and_tag_usage", Description: "Rank category and tag usage and find untagged or uncategorized transactions.", Parameters: object}},
		{Type: "function", Function: llm.ToolFunction{Name: "spending_drivers", Description: "Summarize top spending descriptions and categories.", Parameters: object}},
	}
}

func ExecuteAssistantTool(gdb *gorm.DB, name string, rawArgs string) (map[string]any, AssistantToolArtifact, error) {
	var args map[string]any
	if rawArgs != "" {
		if err := json.Unmarshal([]byte(rawArgs), &args); err != nil {
			return nil, AssistantToolArtifact{}, err
		}
	}
	if args == nil {
		args = map[string]any{}
	}
	switch name {
	case "query_transactions":
		return executeQueryTransactions(gdb, args)
	case "compare_periods":
		return executeComparePeriods(gdb, args)
	case "category_and_tag_usage":
		return executeCategoryAndTagUsage(gdb, args)
	case "spending_drivers":
		return executeSpendingDrivers(gdb, args)
	default:
		return map[string]any{"error": "This tool is outside the curated read-only tool set."}, AssistantToolArtifact{
			ToolSummary: "Tool unavailable",
		}, nil
	}
}

func executeQueryTransactions(gdb *gorm.DB, args map[string]any) (map[string]any, AssistantToolArtifact, error) {
	params := ListTransactionsParams{LedgerRange: "all", Page: 1, PageSize: 5}
	params = ParseAssistantTransactionParams(args)
	res, err := ListTransactions(gdb, params)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	deepLinkValues := url.Values{}
	if params.Category != "" {
		deepLinkValues.Set("category", params.Category)
	}
	if params.Tag != "" {
		deepLinkValues.Set("tag", params.Tag)
	}
	if params.AccountID != "" {
		deepLinkValues.Set("accountId", params.AccountID)
	}
	if params.Kind != "" {
		deepLinkValues.Set("type", params.Kind)
	}
	if params.Search != "" {
		deepLinkValues.Set("search", params.Search)
	}
	if params.UntaggedOnly {
		deepLinkValues.Set("untagged", "true")
	}
	if params.UncategorizedOnly {
		deepLinkValues.Set("uncategorized", "true")
	}
	if params.StartDate != "" {
		deepLinkValues.Set("from", params.StartDate)
	}
	if params.EndDate != "" {
		deepLinkValues.Set("to", params.EndDate)
	}
	if params.MinAmountMinor != 0 {
		deepLinkValues.Set("minAmount", strconv.FormatInt(params.MinAmountMinor, 10))
	}
	if params.MaxAmountMinor != 0 {
		deepLinkValues.Set("maxAmount", strconv.FormatInt(params.MaxAmountMinor, 10))
	}
	deepLink := "/transactions"
	if encoded := deepLinkValues.Encode(); encoded != "" {
		deepLink += "?" + encoded
	}

	preview := make([]AssistantPreviewRow, 0, len(res.Items))
	for _, item := range res.Items {
		preview = append(preview, AssistantPreviewRow{
			ID: item.ID, Remark: item.Remark, Amount: item.AmountMinor,
			Currency: item.Currency, Occurred: item.OccurredAtUtc, Category: item.Category,
		})
	}
	result := map[string]any{"count": res.TotalCount, "items": preview}
	return result, AssistantToolArtifact{
		ToolSummary: "Checked matching transactions",
		DeepLink:    deepLink,
		PreviewRows: preview,
		TotalCount:  res.TotalCount,
	}, nil
}

func ParseAssistantTransactionParams(args map[string]any) ListTransactionsParams {
	params := ListTransactionsParams{LedgerRange: "all", Page: 1, PageSize: 5}
	params.Category, _ = args["category"].(string)
	params.Tag, _ = args["tag"].(string)
	params.AccountID, _ = args["accountId"].(string)
	params.Search, _ = args["search"].(string)
	params.StartDate, _ = args["from"].(string)
	params.EndDate, _ = args["to"].(string)
	params.UntaggedOnly, _ = args["untagged"].(bool)
	params.UncategorizedOnly, _ = args["uncategorized"].(bool)
	if kind, ok := args["type"].(string); ok {
		params.Kind = kind
	}
	if value, ok := args["minAmount"].(float64); ok {
		params.MinAmountMinor = int64(value)
	}
	if value, ok := args["maxAmount"].(float64); ok {
		params.MaxAmountMinor = int64(value)
	}
	return params
}

func executeComparePeriods(gdb *gorm.DB, args map[string]any) (map[string]any, AssistantToolArtifact, error) {
	fromA, _ := args["fromA"].(string)
	toA, _ := args["toA"].(string)
	fromB, _ := args["fromB"].(string)
	toB, _ := args["toB"].(string)
	var result struct {
		ExpenseA int64 `gorm:"column:expense_a"`
		ExpenseB int64 `gorm:"column:expense_b"`
		IncomeA  int64 `gorm:"column:income_a"`
		IncomeB  int64 `gorm:"column:income_b"`
	}
	err := gdb.Raw(`
		SELECT
		  COALESCE(SUM(CASE WHEN kind='expense' AND occurred_at_utc>=? AND occurred_at_utc<? THEN amount_minor ELSE 0 END),0) expense_a,
		  COALESCE(SUM(CASE WHEN kind='expense' AND occurred_at_utc>=? AND occurred_at_utc<? THEN amount_minor ELSE 0 END),0) expense_b,
		  COALESCE(SUM(CASE WHEN kind='income' AND occurred_at_utc>=? AND occurred_at_utc<? THEN amount_minor ELSE 0 END),0) income_a,
		  COALESCE(SUM(CASE WHEN kind='income' AND occurred_at_utc>=? AND occurred_at_utc<? THEN amount_minor ELSE 0 END),0) income_b
		FROM transactions
		WHERE kind IN ('expense','income')`,
		fromA+"T00:00:00Z", toA+"T00:00:00Z", fromB+"T00:00:00Z", toB+"T00:00:00Z",
		fromA+"T00:00:00Z", toA+"T00:00:00Z", fromB+"T00:00:00Z", toB+"T00:00:00Z",
	).Scan(&result).Error
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	return map[string]any{
		"periodA": map[string]int64{"expenseMinor": result.ExpenseA, "incomeMinor": result.IncomeA},
		"periodB": map[string]int64{"expenseMinor": result.ExpenseB, "incomeMinor": result.IncomeB},
	}, AssistantToolArtifact{ToolSummary: "Compared two periods"}, nil
}

func executeCategoryAndTagUsage(gdb *gorm.DB, args map[string]any) (map[string]any, AssistantToolArtifact, error) {
	var categories []struct {
		Name  string `gorm:"column:name"`
		Count int64  `gorm:"column:count"`
	}
	if err := gdb.Raw(`
		SELECT c.name, COUNT(t.id) AS count
		FROM categories c LEFT JOIN transactions t ON t.category_id=c.id
		GROUP BY c.id ORDER BY count ASC, LOWER(c.name) ASC`).Scan(&categories).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	values := make([]map[string]any, 0, len(categories))
	for _, category := range categories {
		values = append(values, map[string]any{"name": category.Name, "count": category.Count})
	}
	return map[string]any{"categories": values}, AssistantToolArtifact{ToolSummary: "Ranked category usage"}, nil
}

func executeSpendingDrivers(gdb *gorm.DB, args map[string]any) (map[string]any, AssistantToolArtifact, error) {
	var rows []struct {
		Remark string `gorm:"column:remark"`
		Total  int64  `gorm:"column:total_minor"`
		Count  int64  `gorm:"column:count"`
	}
	if err := gdb.Raw(`
		SELECT remark, SUM(amount_minor) AS total_minor, COUNT(*) AS count
		FROM transactions
		WHERE kind='expense'
		GROUP BY remark
		ORDER BY total_minor DESC
		LIMIT 10`).Scan(&rows).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	values := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		values = append(values, map[string]any{"remark": row.Remark, "totalMinor": row.Total, "count": row.Count})
	}
	return map[string]any{"topDescriptions": values}, AssistantToolArtifact{ToolSummary: "Summarized top spending drivers"}, nil
}
