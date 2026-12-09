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

	"portspendernote/internal/money"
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
	now := time.Now()
	switch name {
	case "query_transactions":
		return executeQueryTransactions(gdb, args, now)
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

func executeQueryTransactions(gdb *gorm.DB, args map[string]any, now time.Time) (map[string]any, AssistantToolArtifact, error) {
	tz, err := assistantTimezone(gdb)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	params, err := parseAssistantTransactionParams(gdb, args, tz, now)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	res, err := ListTransactions(gdb, params)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	totals, err := aggregateAssistantTransactionTotals(gdb, params)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	preview := make([]AssistantPreviewRow, 0, len(res.Items))
	items := make([]map[string]any, 0, len(res.Items))
	for _, item := range res.Items {
		preview = append(preview, AssistantPreviewRow{
			ID: item.ID, Remark: item.Remark, Amount: item.AmountMinor,
			Currency: item.Currency, Occurred: item.OccurredAtUtc, Category: item.Category,
		})
		items = append(items, map[string]any{
			"remark": item.Remark, "amount": formatMinorAmount(item.AmountMinor, item.Currency),
			"date": assistantLocalDate(item.OccurredAtUtc, tz), "category": item.Category,
			"type": item.Kind,
		})
	}
	result := map[string]any{
		"count":            res.TotalCount,
		"period":           assistantPeriodPayload(params.StartDate, params.EndDate),
		"items":            items,
		"totalsByCurrency": formatAssistantTotals(totals),
	}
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
			totals[row.Currency] = map[string]int64{}
		}
		if row.Kind == "expense" {
			totals[row.Currency]["expense"] = row.Total
			totals[row.Currency]["netSpending"] += row.Total
		} else {
			totals[row.Currency]["income"] = row.Total
			totals[row.Currency]["netSpending"] -= row.Total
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

func parseAssistantTransactionParams(gdb *gorm.DB, args map[string]any, tz string, now time.Time) (ListTransactionsParams, error) {
	params := ListTransactionsParams{LedgerRange: "all", Page: 1, PageSize: 5}
	category, _ := args["category"].(string)
	canonicalCategory, err := resolveAssistantCategoryName(gdb, category)
	if err != nil {
		return params, err
	}
	params.Category = canonicalCategory
	params.Tag, _ = args["tag"].(string)
	params.AccountID, _ = args["accountId"].(string)
	if accountName, _ := args["account"].(string); strings.TrimSpace(accountName) != "" {
		accountID, err := resolveAssistantAccountID(gdb, accountName)
		if err != nil {
			return params, err
		}
		params.AccountID = accountID
	}
	params.Search, _ = args["search"].(string)
	params.StartDate, params.EndDate, err = resolveAssistantRange(args, "period", "from", "to", tz, now)
	if err != nil {
		return params, err
	}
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
	return params, nil
}

// resolveAssistantCategoryName maps a case-insensitive category name to its
// stored spelling; unknown names pass through and simply match nothing.
func resolveAssistantCategoryName(gdb *gorm.DB, name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", nil
	}
	var canonical []string
	if err := gdb.Raw(`SELECT name FROM categories WHERE LOWER(name) = LOWER(?) LIMIT 1`, name).
		Scan(&canonical).Error; err != nil {
		return "", err
	}
	if len(canonical) == 0 {
		return name, nil
	}
	return canonical[0], nil
}

func resolveAssistantAccountID(gdb *gorm.DB, name string) (string, error) {
	var ids []string
	if err := gdb.Raw(`SELECT id FROM accounts WHERE LOWER(name) = LOWER(?) LIMIT 1`, strings.TrimSpace(name)).
		Scan(&ids).Error; err != nil {
		return "", err
	}
	if len(ids) == 0 {
		return "", fmt.Errorf("No account named %q; use one of the account names listed in your instructions.", name)
	}
	return ids[0], nil
}

func assistantTimezone(gdb *gorm.DB) (string, error) {
	tzPtr, _, err := getLocaleConfig(gdb)
	if err != nil {
		return "", err
	}
	if tzPtr != nil && *tzPtr != "" {
		return *tzPtr, nil
	}
	return "UTC", nil
}

const assistantPeriodPresets = "current_cycle, last_cycle, this_month, last_month"

// assistantPresetDates resolves a named period to inclusive calendar-month
// dates in the configured timezone. The Spending cycle is the calendar month.
func assistantPresetDates(period, tz string, now time.Time) (string, string, error) {
	loc, err := LoadTimezone(tz)
	if err != nil {
		return "", "", err
	}
	local := now.In(loc)
	monthOffset := 0
	switch period {
	case "current_cycle", "this_month":
	case "last_cycle", "last_month":
		monthOffset = -1
	default:
		return "", "", fmt.Errorf("Unknown period %q; use one of %s.", period, assistantPeriodPresets)
	}
	first := time.Date(local.Year(), local.Month()+time.Month(monthOffset), 1, 0, 0, 0, 0, time.UTC)
	last := first.AddDate(0, 1, -1)
	return first.Format(time.DateOnly), last.Format(time.DateOnly), nil
}

// resolveAssistantRange returns inclusive from/to dates. Explicit dates win
// over a named period; both empty means all time.
func resolveAssistantRange(args map[string]any, periodKey, fromKey, toKey, tz string, now time.Time) (string, string, error) {
	from, _ := args[fromKey].(string)
	to, _ := args[toKey].(string)
	from, to = strings.TrimSpace(from), strings.TrimSpace(to)
	if from != "" || to != "" {
		if from == "" {
			from = to
		}
		if to == "" {
			to = from
		}
		return from, to, nil
	}
	period, _ := args[periodKey].(string)
	if period = strings.TrimSpace(period); period == "" {
		return "", "", nil
	}
	return assistantPresetDates(period, tz, now)
}

func assistantPeriodPayload(from, to string) map[string]any {
	if from == "" && to == "" {
		return map[string]any{"label": "all_time"}
	}
	return map[string]any{"from": from, "to": to}
}

func assistantLocalDate(utcIso, tz string) string {
	parsed, err := time.Parse(time.RFC3339, utcIso)
	if err != nil {
		return utcIso
	}
	loc, err := LoadTimezone(tz)
	if err != nil {
		return parsed.Format(time.DateOnly)
	}
	return parsed.In(loc).Format(time.DateOnly)
}

// formatMinorAmount renders minor units as a display string with thousand
// separators and the currency's decimal places, e.g. "IDR 150,000" or
// "USD 42.50", so the model never has to scale raw integers.
func formatMinorAmount(minor int64, currency string) string {
	currency = strings.ToUpper(strings.TrimSpace(currency))
	exponent := money.CurrencyExponent(currency)
	sign := ""
	abs := minor
	if minor < 0 {
		sign = "-"
		abs = -minor
	}
	divisor := int64(1)
	for i := 0; i < exponent; i++ {
		divisor *= 10
	}
	whole := strconv.FormatInt(abs/divisor, 10)
	var grouped strings.Builder
	for i, digit := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			grouped.WriteByte(',')
		}
		grouped.WriteRune(digit)
	}
	amount := grouped.String()
	if exponent > 0 {
		amount += fmt.Sprintf(".%0*d", exponent, abs%divisor)
	}
	if currency == "" {
		return sign + amount
	}
	return currency + " " + sign + amount
}

// formatAssistantTotals converts per-currency minor-unit totals into display
// strings under expense/income/netSpending keys.
func formatAssistantTotals(totals map[string]map[string]int64) map[string]map[string]string {
	formatted := make(map[string]map[string]string, len(totals))
	for currency, values := range totals {
		formatted[currency] = map[string]string{
			"expense":     formatMinorAmount(values["expense"], currency),
			"income":      formatMinorAmount(values["income"], currency),
			"netSpending": formatMinorAmount(values["netSpending"], currency),
		}
	}
	return formatted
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
