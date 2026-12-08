package domain

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"sort"
	"strconv"
	"strings"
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
			Name: "query_transactions", Description: "Filter transactions and return exact count, per-currency expense/income/net-spending totals, top rows, and a verified transaction link.",
			Parameters: map[string]any{"type": "object", "properties": map[string]any{
				"category": map[string]any{"type": "string"}, "tag": map[string]any{"type": "string"},
				"accountId": map[string]any{"type": "string"}, "search": map[string]any{"type": "string"},
				"untagged": map[string]any{"type": "boolean"}, "uncategorized": map[string]any{"type": "boolean"},
				"unreviewed": map[string]any{"type": "boolean"},
				"type":       map[string]any{"type": "string", "enum": []string{"expense", "income", "transfer"}},
				"from":       map[string]any{"type": "string", "format": "date"}, "to": map[string]any{"type": "string", "format": "date"},
				"minAmount": map[string]any{"type": "integer"}, "maxAmount": map[string]any{"type": "integer"},
			}},
		}},
		{Type: "function", Function: llm.ToolFunction{
			Name: "compare_periods", Description: "Compare expense, income, net spending, and per-category expense deltas between two inclusive date ranges.",
			Parameters: map[string]any{"type": "object", "required": []string{"fromA", "toA", "fromB", "toB"}, "properties": map[string]any{
				"fromA": map[string]any{"type": "string", "format": "date"}, "toA": map[string]any{"type": "string", "format": "date"},
				"fromB": map[string]any{"type": "string", "format": "date"}, "toB": map[string]any{"type": "string", "format": "date"},
			}},
		}},
		{Type: "function", Function: llm.ToolFunction{Name: "category_and_tag_usage", Description: "Rank categories and tags by transaction count and expense totals by currency; include untagged and uncategorized counts with verified links.", Parameters: map[string]any{"type": "object", "properties": map[string]any{}}}},
		{Type: "function", Function: llm.ToolFunction{Name: "spending_drivers", Description: "Summarize all-time top expense descriptions, repeated-description charge patterns (not confirmed subscriptions), category concentration, and per-account cashflow by currency.", Parameters: map[string]any{"type": "object", "properties": map[string]any{}}}},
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
	params := ParseAssistantTransactionParams(args)
	res, err := ListTransactions(gdb, params)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	totals, err := aggregateAssistantTransactionTotals(gdb, params)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	preview := make([]AssistantPreviewRow, 0, len(res.Items))
	for _, item := range res.Items {
		preview = append(preview, AssistantPreviewRow{
			ID: item.ID, Remark: item.Remark, Amount: item.AmountMinor,
			Currency: item.Currency, Occurred: item.OccurredAtUtc, Category: item.Category,
		})
	}
	result := map[string]any{"count": res.TotalCount, "items": preview, "totalsByCurrency": totals}
	return result, AssistantToolArtifact{
		ToolSummary: "Checked matching transactions",
		DeepLink:    assistantTransactionsDeepLink(params),
		PreviewRows: preview,
		TotalCount:  res.TotalCount,
	}, nil
}

func aggregateAssistantTransactionTotals(
	gdb *gorm.DB,
	params ListTransactionsParams,
) (map[string]map[string]int64, error) {
	totals := map[string]map[string]int64{}
	tz, currency, err := getLocaleConfig(gdb)
	if err != nil {
		return nil, err
	}
	if tz == nil || *tz == "" || currency == nil || *currency == "" {
		return totals, nil
	}
	query, err := buildTransactionListQuery(params, *tz)
	if err != nil {
		return nil, err
	}
	var rows []struct {
		Currency string `gorm:"column:currency"`
		Kind     string `gorm:"column:kind"`
		Total    int64  `gorm:"column:total_minor"`
	}
	if err := gdb.Raw(`
		SELECT t.currency, t.kind, COALESCE(SUM(t.amount_minor), 0) AS total_minor
		FROM transactions t `+query.whereClause+`
		GROUP BY t.currency, t.kind`, query.args...).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		if row.Kind != "expense" && row.Kind != "income" {
			continue
		}
		if totals[row.Currency] == nil {
			totals[row.Currency] = map[string]int64{
				"expenseMinor": 0,
				"incomeMinor":  0,
				"netMinor":     0,
			}
		}
		if row.Kind == "expense" {
			totals[row.Currency]["expenseMinor"] = row.Total
			totals[row.Currency]["netMinor"] += row.Total
		} else {
			totals[row.Currency]["incomeMinor"] = row.Total
			totals[row.Currency]["netMinor"] -= row.Total
		}
	}
	return totals, nil
}

func assistantTransactionsDeepLink(params ListTransactionsParams) string {
	values := url.Values{}
	if params.Category != "" {
		values.Set("category", params.Category)
	}
	if params.Tag != "" {
		values.Set("tag", params.Tag)
	}
	if params.AccountID != "" {
		values.Set("accountId", params.AccountID)
	}
	if params.Kind != "" {
		values.Set("type", params.Kind)
	}
	if params.Search != "" {
		values.Set("search", params.Search)
	}
	if params.UntaggedOnly {
		values.Set("untagged", "true")
	}
	if params.UncategorizedOnly {
		values.Set("uncategorized", "true")
	}
	if params.UnreviewedOnly {
		values.Set("unreviewed", "true")
	}
	if params.StartDate != "" {
		values.Set("from", params.StartDate)
	}
	if params.EndDate != "" {
		values.Set("to", params.EndDate)
	}
	if params.MinAmountMinor != nil {
		values.Set("minAmount", strconv.FormatInt(*params.MinAmountMinor, 10))
	}
	if params.MaxAmountMinor != nil {
		values.Set("maxAmount", strconv.FormatInt(*params.MaxAmountMinor, 10))
	}
	if encoded := values.Encode(); encoded != "" {
		return "/transactions?" + encoded
	}
	return "/transactions"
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
	params.UnreviewedOnly, _ = args["unreviewed"].(bool)
	if kind, ok := args["type"].(string); ok {
		params.Kind = kind
	}
	if value, ok := args["minAmount"].(float64); ok {
		amount := int64(value)
		params.MinAmountMinor = &amount
	}
	if value, ok := args["maxAmount"].(float64); ok {
		amount := int64(value)
		params.MaxAmountMinor = &amount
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
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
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
		Category string `gorm:"column:category"`
		Period   string `gorm:"column:period"`
		Total    int64  `gorm:"column:total_minor"`
	}
	err = gdb.Raw(`
		SELECT t.currency, t.kind, COALESCE(c.name, 'Uncategorized') AS category,
		       'A' AS period, SUM(t.amount_minor) AS total_minor
		FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
		WHERE t.kind IN ('expense','income') AND t.occurred_at_utc>=? AND t.occurred_at_utc<?
		GROUP BY t.currency, t.kind, category
		UNION ALL
		SELECT t.currency, t.kind, COALESCE(c.name, 'Uncategorized') AS category,
		       'B' AS period, SUM(t.amount_minor) AS total_minor
		FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
		WHERE t.kind IN ('expense','income') AND t.occurred_at_utc>=? AND t.occurred_at_utc<?
		GROUP BY t.currency, t.kind, category`,
		startA, endA, startB, endB,
	).Scan(&rows).Error
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	periodA := map[string]map[string]int64{}
	periodB := map[string]map[string]int64{}
	type categoryDelta struct {
		Currency            string `json:"currency"`
		Category            string `json:"category"`
		PeriodAExpenseMinor int64  `json:"periodAExpenseMinor"`
		PeriodBExpenseMinor int64  `json:"periodBExpenseMinor"`
		DeltaExpenseMinor   int64  `json:"deltaExpenseMinor"`
	}
	categoryDeltas := map[string]*categoryDelta{}
	for _, row := range rows {
		target := periodA
		if row.Period == "B" {
			target = periodB
		}
		if target[row.Currency] == nil {
			target[row.Currency] = map[string]int64{
				"expenseMinor": 0,
				"incomeMinor":  0,
				"netMinor":     0,
			}
		}
		if row.Kind == "expense" {
			target[row.Currency]["expenseMinor"] += row.Total
			target[row.Currency]["netMinor"] += row.Total
			key := row.Currency + "\x00" + row.Category
			delta := categoryDeltas[key]
			if delta == nil {
				delta = &categoryDelta{Currency: row.Currency, Category: row.Category}
				categoryDeltas[key] = delta
			}
			if row.Period == "A" {
				delta.PeriodAExpenseMinor += row.Total
			} else {
				delta.PeriodBExpenseMinor += row.Total
			}
		}
		if row.Kind == "income" {
			target[row.Currency]["incomeMinor"] += row.Total
			target[row.Currency]["netMinor"] -= row.Total
		}
	}
	deltas := make([]categoryDelta, 0, len(categoryDeltas))
	for _, delta := range categoryDeltas {
		delta.DeltaExpenseMinor = delta.PeriodBExpenseMinor - delta.PeriodAExpenseMinor
		deltas = append(deltas, *delta)
	}
	sort.Slice(deltas, func(i, j int) bool {
		if deltas[i].Currency != deltas[j].Currency {
			return deltas[i].Currency < deltas[j].Currency
		}
		return deltas[i].Category < deltas[j].Category
	})
	return map[string]any{
		"periodA":        periodA,
		"periodB":        periodB,
		"categoryDeltas": deltas,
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
	startUtc, endUtc, err := GetDateRangeUtcBounds(from, nextEnd.Format("2006-01-02"), tz)
	if err != nil {
		return "", "", err
	}
	return startUtc, endUtc, nil
}

func executeCategoryAndTagUsage(gdb *gorm.DB, args map[string]any) (map[string]any, AssistantToolArtifact, error) {
	categories, err := ListCategories(gdb)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	sort.SliceStable(categories, func(i, j int) bool {
		if categories[i].TransactionCount != categories[j].TransactionCount {
			return categories[i].TransactionCount < categories[j].TransactionCount
		}
		return strings.ToLower(categories[i].Name) < strings.ToLower(categories[j].Name)
	})
	var categoryTotals []struct {
		ID       string `gorm:"column:id"`
		Currency string `gorm:"column:currency"`
		Total    int64  `gorm:"column:total_minor"`
	}
	if err := gdb.Raw(`
		SELECT c.id, t.currency, SUM(t.amount_minor) AS total_minor
		FROM categories c JOIN transactions t ON t.category_id=c.id
		WHERE t.kind='expense'
		GROUP BY c.id, t.currency`).Scan(&categoryTotals).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	categoryTotalsByID := map[string]map[string]int64{}
	for _, row := range categoryTotals {
		if categoryTotalsByID[row.ID] == nil {
			categoryTotalsByID[row.ID] = map[string]int64{}
		}
		categoryTotalsByID[row.ID][row.Currency] = row.Total
	}
	values := make([]map[string]any, 0, len(categories))
	for _, category := range categories {
		totals := categoryTotalsByID[category.ID]
		if totals == nil {
			totals = map[string]int64{}
		}
		values = append(values, map[string]any{
			"name": category.Name, "count": category.TransactionCount, "expenseTotalsByCurrency": totals,
		})
	}
	tags, err := ListTags(gdb)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	sort.SliceStable(tags, func(i, j int) bool {
		if tags[i].TransactionCount != tags[j].TransactionCount {
			return tags[i].TransactionCount < tags[j].TransactionCount
		}
		return strings.ToLower(tags[i].Name) < strings.ToLower(tags[j].Name)
	})
	var tagTotals []struct {
		ID       string `gorm:"column:id"`
		Currency string `gorm:"column:currency"`
		Total    int64  `gorm:"column:total_minor"`
	}
	if err := gdb.Raw(`
		SELECT tg.id, t.currency, SUM(t.amount_minor) AS total_minor
		FROM tags tg
		JOIN transaction_tags tt ON tt.tag_id=tg.id
		JOIN transactions t ON t.id=tt.transaction_id
		WHERE t.kind='expense'
		GROUP BY tg.id, t.currency`).Scan(&tagTotals).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	tagTotalsByID := map[string]map[string]int64{}
	for _, row := range tagTotals {
		if tagTotalsByID[row.ID] == nil {
			tagTotalsByID[row.ID] = map[string]int64{}
		}
		tagTotalsByID[row.ID][row.Currency] = row.Total
	}
	tagValues := make([]map[string]any, 0, len(tags))
	for _, tag := range tags {
		totals := tagTotalsByID[tag.ID]
		if totals == nil {
			totals = map[string]int64{}
		}
		tagValues = append(tagValues, map[string]any{
			"name": tag.Name, "count": tag.TransactionCount, "expenseTotalsByCurrency": totals,
		})
	}
	untaggedCount, err := countAssistantTransactions(gdb, ListTransactionsParams{
		LedgerRange: "all", UntaggedOnly: true, Page: 1, PageSize: 1,
	})
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	uncategorizedCount, err := countAssistantTransactions(gdb, ListTransactionsParams{
		LedgerRange: "all", UncategorizedOnly: true, Page: 1, PageSize: 1,
	})
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	return map[string]any{
		"categories": values,
		"tags":       tagValues,
		"untagged": map[string]any{
			"count": untaggedCount,
			"deepLink": assistantTransactionsDeepLink(ListTransactionsParams{
				UntaggedOnly: true,
			}),
		},
		"uncategorized": map[string]any{
			"count": uncategorizedCount,
			"deepLink": assistantTransactionsDeepLink(ListTransactionsParams{
				UncategorizedOnly: true,
			}),
		},
	}, AssistantToolArtifact{ToolSummary: "Ranked category and tag usage"}, nil
}

func countAssistantTransactions(gdb *gorm.DB, params ListTransactionsParams) (int64, error) {
	result, err := ListTransactions(gdb, params)
	if err != nil {
		return 0, err
	}
	return result.TotalCount, nil
}

func executeSpendingDrivers(gdb *gorm.DB, args map[string]any) (map[string]any, AssistantToolArtifact, error) {
	var descriptions []struct {
		Remark   string `gorm:"column:remark"`
		Total    int64  `gorm:"column:total_minor"`
		Count    int64  `gorm:"column:count"`
		Currency string `gorm:"column:currency"`
	}
	if err := gdb.Raw(`
		WITH grouped_descriptions AS (
			SELECT remark, currency, SUM(amount_minor) AS total_minor, COUNT(*) AS count
			FROM transactions
			WHERE kind='expense'
			GROUP BY remark, currency
		),
		ranked_descriptions AS (
			SELECT remark, currency, total_minor, count,
			       ROW_NUMBER() OVER (
				       PARTITION BY currency
				       ORDER BY total_minor DESC, LOWER(remark) ASC
			       ) AS description_rank
			FROM grouped_descriptions
		)
		SELECT remark, currency, total_minor, count
		FROM ranked_descriptions
		WHERE description_rank <= 10
		ORDER BY currency, total_minor DESC, LOWER(remark) ASC`).Scan(&descriptions).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	topDescriptions := make([]map[string]any, 0, len(descriptions))
	for _, row := range descriptions {
		topDescriptions = append(topDescriptions, map[string]any{
			"remark": row.Remark, "currency": row.Currency,
			"totalMinor": row.Total, "count": row.Count,
		})
	}

	var recurringRows []struct {
		Remark   string `gorm:"column:remark"`
		Currency string `gorm:"column:currency"`
		Total    int64  `gorm:"column:total_minor"`
		Count    int64  `gorm:"column:count"`
		Average  int64  `gorm:"column:average_minor"`
	}
	if err := gdb.Raw(`
		SELECT MIN(remark) AS remark, currency, SUM(amount_minor) AS total_minor,
		       COUNT(*) AS count, CAST(AVG(amount_minor) AS INTEGER) AS average_minor
		FROM transactions
		WHERE kind='expense'
		GROUP BY LOWER(TRIM(remark)), currency
		HAVING COUNT(*) >= 2
		ORDER BY currency, total_minor DESC, LOWER(MIN(remark)) ASC`).Scan(&recurringRows).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	recurringCharges := make([]map[string]any, 0, len(recurringRows))
	for _, row := range recurringRows {
		recurringCharges = append(recurringCharges, map[string]any{
			"remark": row.Remark, "currency": row.Currency,
			"totalMinor": row.Total, "transactionCount": row.Count,
			"averageMinor": row.Average,
		})
	}

	var categoryRows []struct {
		Category string `gorm:"column:category"`
		Currency string `gorm:"column:currency"`
		Total    int64  `gorm:"column:total_minor"`
		Count    int64  `gorm:"column:count"`
	}
	if err := gdb.Raw(`
		SELECT COALESCE(c.name, 'Uncategorized') AS category, t.currency,
		       SUM(t.amount_minor) AS total_minor, COUNT(*) AS count
		FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
		WHERE t.kind='expense'
		GROUP BY category, t.currency
		ORDER BY t.currency, total_minor DESC, category ASC`).Scan(&categoryRows).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	expensesByCurrency := map[string]int64{}
	for _, row := range categoryRows {
		expensesByCurrency[row.Currency] += row.Total
	}
	categoryConcentration := make([]map[string]any, 0, len(categoryRows))
	for _, row := range categoryRows {
		share := 0.0
		if total := expensesByCurrency[row.Currency]; total > 0 {
			share = float64(row.Total) * 100 / float64(total)
		}
		categoryConcentration = append(categoryConcentration, map[string]any{
			"category": row.Category, "currency": row.Currency,
			"totalMinor": row.Total, "count": row.Count,
			"sharePercent": share,
		})
	}

	var accountRows []struct {
		AccountID   string `gorm:"column:account_id"`
		AccountName string `gorm:"column:account_name"`
		Currency    string `gorm:"column:currency"`
		NetMinor    int64  `gorm:"column:net_minor"`
	}
	if err := gdb.Raw(`
		SELECT movements.account_id, a.name AS account_name, movements.currency,
		       -SUM(movements.signed_outflow_minor) AS net_minor
		FROM (` + accountMovementsSQL + `) AS movements
		JOIN accounts a ON a.id=movements.account_id
		GROUP BY movements.account_id, a.name, movements.currency
		ORDER BY a.name, movements.currency`).Scan(&accountRows).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	accountCashflow := make([]map[string]any, 0, len(accountRows))
	for _, row := range accountRows {
		accountCashflow = append(accountCashflow, map[string]any{
			"accountId": row.AccountID, "account": row.AccountName,
			"currency": row.Currency, "netCashflowMinor": row.NetMinor,
		})
	}

	return map[string]any{
		"topDescriptions":       topDescriptions,
		"recurringCharges":      recurringCharges,
		"categoryConcentration": categoryConcentration,
		"accountCashflow":       accountCashflow,
	}, AssistantToolArtifact{ToolSummary: "Summarized spending drivers"}, nil
}
