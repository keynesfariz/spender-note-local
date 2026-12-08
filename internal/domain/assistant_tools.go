package domain

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"time"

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
	return []llm.ToolDefinition{
		{Type: "function", Function: llm.ToolFunction{
			Name: "query_transactions", Description: "List and summarize transactions with curated filters.",
			Parameters: map[string]any{"type": "object", "properties": map[string]any{
				"category": map[string]any{"type": "string"}, "tag": map[string]any{"type": "string"},
				"accountId": map[string]any{"type": "string"}, "search": map[string]any{"type": "string"},
				"untagged": map[string]any{"type": "boolean"}, "uncategorized": map[string]any{"type": "boolean"},
				"type": map[string]any{"type": "string", "enum": []string{"expense", "income", "transfer"}},
				"from": map[string]any{"type": "string", "format": "date"}, "to": map[string]any{"type": "string", "format": "date"},
				"minAmount": map[string]any{"type": "number"}, "maxAmount": map[string]any{"type": "number"},
			}},
		}},
		{Type: "function", Function: llm.ToolFunction{
			Name: "compare_periods", Description: "Compare spending and income between two inclusive date ranges.",
			Parameters: map[string]any{"type": "object", "required": []string{"fromA", "toA", "fromB", "toB"}, "properties": map[string]any{
				"fromA": map[string]any{"type": "string", "format": "date"}, "toA": map[string]any{"type": "string", "format": "date"},
				"fromB": map[string]any{"type": "string", "format": "date"}, "toB": map[string]any{"type": "string", "format": "date"},
			}},
		}},
		{Type: "function", Function: llm.ToolFunction{Name: "category_and_tag_usage", Description: "Rank category and tag usage.", Parameters: map[string]any{"type": "object", "properties": map[string]any{}}}},
		{Type: "function", Function: llm.ToolFunction{Name: "spending_drivers", Description: "Summarize top spending descriptions by currency.", Parameters: map[string]any{"type": "object", "properties": map[string]any{}}}},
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
	params := ListTransactionsParams{LedgerRange: "all", Page: 1, PageSize: 100000}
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
	sums := map[string]map[string]int64{}
	for _, item := range res.Items {
		preview = append(preview, AssistantPreviewRow{
			ID: item.ID, Remark: item.Remark, Amount: item.AmountMinor,
			Currency: item.Currency, Occurred: item.OccurredAtUtc, Category: item.Category,
		})
		if _, ok := sums[item.Currency]; !ok {
			sums[item.Currency] = map[string]int64{"expenseMinor": 0, "incomeMinor": 0, "netMinor": 0}
		}
		switch item.Kind {
		case "expense":
			sums[item.Currency]["expenseMinor"] += item.AmountMinor
			sums[item.Currency]["netMinor"] -= item.AmountMinor
		case "income":
			sums[item.Currency]["incomeMinor"] += item.AmountMinor
			sums[item.Currency]["netMinor"] += item.AmountMinor
		}
	}
	if len(preview) > 5 {
		preview = preview[:5]
	}
	result := map[string]any{"count": res.TotalCount, "items": preview, "totalsByCurrency": sums}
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
	for name, value := range map[string]string{"fromA": fromA, "toA": toA, "fromB": fromB, "toB": toB} {
		if value == "" {
			return nil, AssistantToolArtifact{}, fmt.Errorf("%s is required", name)
		}
	}
	tzPtr, _, err := getLocaleConfig(gdb)
	tz := "UTC"
	if tzPtr != nil && *tzPtr != "" {
		tz = *tzPtr
	}
	startA, endA, err := inclusiveDateBounds(fromA, toA, tz)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	startB, endB, err := inclusiveDateBounds(fromB, toB, tz)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	var rows []struct {
		Currency string `gorm:"column:currency"`
		Kind     string `gorm:"column:kind"`
		Period   string `gorm:"column:period"`
		Total    int64  `gorm:"column:total_minor"`
	}
	err = gdb.Raw(`
		SELECT currency, kind, 'A' AS period, SUM(amount_minor) AS total_minor
		FROM transactions
		WHERE kind IN ('expense','income') AND occurred_at_utc>=? AND occurred_at_utc<?
		GROUP BY currency, kind
		UNION ALL
		SELECT currency, kind, 'B' AS period, SUM(amount_minor) AS total_minor
		FROM transactions
		WHERE kind IN ('expense','income') AND occurred_at_utc>=? AND occurred_at_utc<?
		GROUP BY currency, kind`,
		startA, endA, startB, endB,
	).Scan(&rows).Error
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	periodA := map[string]map[string]int64{}
	periodB := map[string]map[string]int64{}
	for _, row := range rows {
		target := periodA
		if row.Period == "B" {
			target = periodB
		}
		if target[row.Currency] == nil {
			target[row.Currency] = map[string]int64{"expenseMinor": 0, "incomeMinor": 0}
		}
		if row.Kind == "expense" {
			target[row.Currency]["expenseMinor"] = row.Total
		}
		if row.Kind == "income" {
			target[row.Currency]["incomeMinor"] = row.Total
		}
	}
	return map[string]any{
		"periodA": periodA,
		"periodB": periodB,
	}, AssistantToolArtifact{ToolSummary: "Compared two periods"}, nil
}

func inclusiveDateBounds(from, to, tz string) (string, string, error) {
	startDate, err := time.Parse("2006-01-02", from)
	if err != nil {
		return "", "", errors.New("Invalid from date; use YYYY-MM-DD.")
	}
	endDate, err := time.Parse("2006-01-02", to)
	if err != nil {
		return "", "", errors.New("Invalid to date; use YYYY-MM-DD.")
	}
	if endDate.Before(startDate) {
		return "", "", errors.New("The end date must not precede the start date.")
	}
	nextEnd := endDate.AddDate(0, 0, 1)
	startUtc, _, err := GetDateRangeUtcBounds(from, nextEnd.Format("2006-01-02"), tz)
	if err != nil {
		return "", "", err
	}
	_, endUtc, err := GetDateRangeUtcBounds(from, nextEnd.Format("2006-01-02"), tz)
	if err != nil {
		return "", "", err
	}
	return startUtc, endUtc, nil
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
	var tags []struct {
		Name  string `gorm:"column:name"`
		Count int64  `gorm:"column:count"`
	}
	if err := gdb.Raw(`
		SELECT tg.name, COUNT(tt.transaction_id) AS count
		FROM tags tg LEFT JOIN transaction_tags tt ON tt.tag_id=tg.id
		GROUP BY tg.id ORDER BY count ASC, LOWER(tg.name) ASC`).Scan(&tags).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	tagValues := make([]map[string]any, 0, len(tags))
	for _, tag := range tags {
		tagValues = append(tagValues, map[string]any{"name": tag.Name, "count": tag.Count})
	}
	return map[string]any{"categories": values, "tags": tagValues}, AssistantToolArtifact{ToolSummary: "Ranked category and tag usage"}, nil
}

func executeSpendingDrivers(gdb *gorm.DB, args map[string]any) (map[string]any, AssistantToolArtifact, error) {
	var rows []struct {
		Remark   string `gorm:"column:remark"`
		Total    int64  `gorm:"column:total_minor"`
		Count    int64  `gorm:"column:count"`
		Currency string `gorm:"column:currency"`
	}
	if err := gdb.Raw(`
		SELECT remark, currency, SUM(amount_minor) AS total_minor, COUNT(*) AS count
		FROM transactions
		WHERE kind='expense'
		GROUP BY remark, currency
		ORDER BY currency, total_minor DESC
		LIMIT 10`).Scan(&rows).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	values := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		values = append(values, map[string]any{"remark": row.Remark, "currency": row.Currency, "totalMinor": row.Total, "count": row.Count})
	}
	return map[string]any{"topDescriptions": values}, AssistantToolArtifact{ToolSummary: "Summarized top spending drivers"}, nil
}
