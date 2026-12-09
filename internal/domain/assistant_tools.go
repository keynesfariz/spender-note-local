package domain

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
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
		return executeComparePeriods(gdb, args, now)
	case "category_and_tag_usage":
		return executeCategoryAndTagUsage(gdb, args, now)
	case "spending_drivers":
		return executeSpendingDrivers(gdb, args, now)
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

// assistantRange is an inclusive local-date range with its UTC bounds. The
// zero value means all time.
type assistantRange struct {
	from, to, startUtc, endUtc string
}

func resolveAssistantUtcRange(
	args map[string]any, periodKey, fromKey, toKey, tz string, now time.Time,
) (assistantRange, error) {
	from, to, err := resolveAssistantRange(args, periodKey, fromKey, toKey, tz, now)
	if err != nil || from == "" {
		return assistantRange{}, err
	}
	startUtc, endUtc, err := GetDateRangeUtcBounds(from, to, tz)
	if err != nil {
		return assistantRange{}, err
	}
	return assistantRange{from: from, to: to, startUtc: startUtc, endUtc: endUtc}, nil
}

// and returns an SQL fragment that limits column to the range, or nothing
// for all time.
func (r assistantRange) and(column string) (string, []any) {
	if r.startUtc == "" {
		return "", nil
	}
	return " AND " + column + " >= ? AND " + column + " < ?", []any{r.startUtc, r.endUtc}
}

func (r assistantRange) payload() map[string]any {
	return assistantPeriodPayload(r.from, r.to)
}

// days counts the inclusive days in the range. A range that contains today
// counts only through today, so daily averages for an in-progress month are
// not diluted by days that have not happened yet.
func (r assistantRange) days(tz string, now time.Time) (int, error) {
	start, err := time.Parse(time.DateOnly, r.from)
	if err != nil {
		return 0, err
	}
	end, err := time.Parse(time.DateOnly, r.to)
	if err != nil {
		return 0, err
	}
	loc, err := LoadTimezone(tz)
	if err != nil {
		return 0, err
	}
	local := now.In(loc)
	today := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, time.UTC)
	if !today.Before(start) && today.Before(end) {
		end = today
	}
	return int(end.Sub(start).Hours()/24) + 1, nil
}

func addAssistantTotal(totals map[string]map[string]int64, currency, kind string, amount int64) {
	if totals[currency] == nil {
		totals[currency] = map[string]int64{}
	}
	switch kind {
	case "expense":
		totals[currency]["expense"] += amount
		totals[currency]["netSpending"] += amount
	case "income":
		totals[currency]["income"] += amount
		totals[currency]["netSpending"] -= amount
	}
}

func assistantComparePeriodPayload(
	r assistantRange, days int, totals map[string]map[string]int64,
) map[string]any {
	averages := make(map[string]map[string]int64, len(totals))
	for currency, values := range totals {
		averages[currency] = map[string]int64{}
		for key, value := range values {
			averages[currency][key] = int64(math.Round(float64(value) / float64(days)))
		}
	}
	return map[string]any{
		"from":         r.from,
		"to":           r.to,
		"days":         days,
		"totals":       formatAssistantTotals(totals),
		"dailyAverage": formatAssistantTotals(averages),
	}
}

func executeComparePeriods(gdb *gorm.DB, args map[string]any, now time.Time) (map[string]any, AssistantToolArtifact, error) {
	tz, err := assistantTimezone(gdb)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	rangeA, err := resolveAssistantUtcRange(args, "periodA", "fromA", "toA", tz, now)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	rangeB, err := resolveAssistantUtcRange(args, "periodB", "fromB", "toB", tz, now)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	if rangeA.from == "" || rangeB.from == "" {
		return nil, AssistantToolArtifact{}, errors.New(
			"Provide two periods: periodA and periodB presets, or fromA/toA and fromB/toB dates.")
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
		rangeA.startUtc, rangeA.endUtc, rangeB.startUtc, rangeB.endUtc,
	).Scan(&rows).Error
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	totalsA := map[string]map[string]int64{}
	totalsB := map[string]map[string]int64{}
	type categoryDelta struct {
		currency, category string
		a, b               int64
	}
	categoryDeltas := map[string]*categoryDelta{}
	for _, row := range rows {
		target := totalsA
		if row.Period == "B" {
			target = totalsB
		}
		addAssistantTotal(target, row.Currency, row.Kind, row.Total)
		if row.Kind != "expense" {
			continue
		}
		key := row.Currency + "\x00" + row.Category
		delta := categoryDeltas[key]
		if delta == nil {
			delta = &categoryDelta{currency: row.Currency, category: row.Category}
			categoryDeltas[key] = delta
		}
		if row.Period == "A" {
			delta.a += row.Total
		} else {
			delta.b += row.Total
		}
	}
	sorted := make([]*categoryDelta, 0, len(categoryDeltas))
	for _, delta := range categoryDeltas {
		sorted = append(sorted, delta)
	}
	sort.Slice(sorted, func(i, j int) bool {
		if sorted[i].currency != sorted[j].currency {
			return sorted[i].currency < sorted[j].currency
		}
		return sorted[i].category < sorted[j].category
	})
	deltas := make([]map[string]any, 0, len(sorted))
	for _, delta := range sorted {
		deltas = append(deltas, map[string]any{
			"currency":       delta.currency,
			"category":       delta.category,
			"periodAExpense": formatMinorAmount(delta.a, delta.currency),
			"periodBExpense": formatMinorAmount(delta.b, delta.currency),
			"deltaExpense":   formatMinorAmount(delta.b-delta.a, delta.currency),
		})
	}
	daysA, err := rangeA.days(tz, now)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	daysB, err := rangeB.days(tz, now)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	return map[string]any{
		"periodA":        assistantComparePeriodPayload(rangeA, daysA, totalsA),
		"periodB":        assistantComparePeriodPayload(rangeB, daysB, totalsB),
		"categoryDeltas": deltas,
	}, AssistantToolArtifact{ToolSummary: "Compared two periods"}, nil
}

// assistantUsageRanking ranks categories or tags from fewest to most
// transactions. countSQL returns id, name, transaction_count; totalsSQL
// returns id, currency, total_minor for expenses. Both take args.
func assistantUsageRanking(gdb *gorm.DB, countSQL, totalsSQL string, args []any) ([]map[string]any, error) {
	var counts []struct {
		ID    string `gorm:"column:id"`
		Name  string `gorm:"column:name"`
		Count int64  `gorm:"column:transaction_count"`
	}
	if err := gdb.Raw(countSQL, args...).Scan(&counts).Error; err != nil {
		return nil, err
	}
	sort.SliceStable(counts, func(i, j int) bool {
		if counts[i].Count != counts[j].Count {
			return counts[i].Count < counts[j].Count
		}
		return strings.ToLower(counts[i].Name) < strings.ToLower(counts[j].Name)
	})
	var totals []struct {
		ID       string `gorm:"column:id"`
		Currency string `gorm:"column:currency"`
		Total    int64  `gorm:"column:total_minor"`
	}
	if err := gdb.Raw(totalsSQL, args...).Scan(&totals).Error; err != nil {
		return nil, err
	}
	totalsByID := map[string]map[string]string{}
	for _, row := range totals {
		if totalsByID[row.ID] == nil {
			totalsByID[row.ID] = map[string]string{}
		}
		totalsByID[row.ID][row.Currency] = formatMinorAmount(row.Total, row.Currency)
	}
	ranking := make([]map[string]any, 0, len(counts))
	for _, row := range counts {
		rowTotals := totalsByID[row.ID]
		if rowTotals == nil {
			rowTotals = map[string]string{}
		}
		ranking = append(ranking, map[string]any{
			"name": row.Name, "count": row.Count, "expenseTotalsByCurrency": rowTotals,
		})
	}
	return ranking, nil
}

func executeCategoryAndTagUsage(gdb *gorm.DB, args map[string]any, now time.Time) (map[string]any, AssistantToolArtifact, error) {
	tz, err := assistantTimezone(gdb)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	r, err := resolveAssistantUtcRange(args, "period", "from", "to", tz, now)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	rangeSQL, rangeArgs := r.and("t.occurred_at_utc")
	categories, err := assistantUsageRanking(gdb, `
		SELECT c.id, c.name, COUNT(t.id) AS transaction_count
		FROM categories c
		LEFT JOIN transactions t ON t.category_id=c.id`+rangeSQL+`
		GROUP BY c.id`, `
		SELECT c.id, t.currency, SUM(t.amount_minor) AS total_minor
		FROM categories c JOIN transactions t ON t.category_id=c.id
		WHERE t.kind='expense'`+rangeSQL+`
		GROUP BY c.id, t.currency`, rangeArgs)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	tags, err := assistantUsageRanking(gdb, `
		SELECT tg.id, tg.name, COUNT(t.id) AS transaction_count
		FROM tags tg
		LEFT JOIN transaction_tags tt ON tt.tag_id=tg.id
		LEFT JOIN transactions t ON t.id=tt.transaction_id`+rangeSQL+`
		GROUP BY tg.id`, `
		SELECT tg.id, t.currency, SUM(t.amount_minor) AS total_minor
		FROM tags tg
		JOIN transaction_tags tt ON tt.tag_id=tg.id
		JOIN transactions t ON t.id=tt.transaction_id
		WHERE t.kind='expense'`+rangeSQL+`
		GROUP BY tg.id, t.currency`, rangeArgs)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	untagged := ListTransactionsParams{
		LedgerRange: "all", StartDate: r.from, EndDate: r.to, UntaggedOnly: true, Page: 1, PageSize: 1,
	}
	uncategorized := ListTransactionsParams{
		LedgerRange: "all", StartDate: r.from, EndDate: r.to, UncategorizedOnly: true, Page: 1, PageSize: 1,
	}
	untaggedCount, err := countAssistantTransactions(gdb, untagged)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	uncategorizedCount, err := countAssistantTransactions(gdb, uncategorized)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	return map[string]any{
		"period":     r.payload(),
		"categories": categories,
		"tags":       tags,
		"untagged": map[string]any{
			"count":    untaggedCount,
			"deepLink": assistantTransactionsDeepLink(untagged),
		},
		"uncategorized": map[string]any{
			"count":    uncategorizedCount,
			"deepLink": assistantTransactionsDeepLink(uncategorized),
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

func executeSpendingDrivers(gdb *gorm.DB, args map[string]any, now time.Time) (map[string]any, AssistantToolArtifact, error) {
	tz, err := assistantTimezone(gdb)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	r, err := resolveAssistantUtcRange(args, "period", "from", "to", tz, now)
	if err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	rangeSQL, rangeArgs := r.and("occurred_at_utc")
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
			WHERE kind='expense'`+rangeSQL+`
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
		ORDER BY currency, total_minor DESC, LOWER(remark) ASC`, rangeArgs...).Scan(&descriptions).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	topDescriptions := make([]map[string]any, 0, len(descriptions))
	for _, row := range descriptions {
		topDescriptions = append(topDescriptions, map[string]any{
			"remark": row.Remark, "currency": row.Currency,
			"total": formatMinorAmount(row.Total, row.Currency), "count": row.Count,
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
		WHERE kind='expense'`+rangeSQL+`
		GROUP BY LOWER(TRIM(remark)), currency
		HAVING COUNT(*) >= 2
		ORDER BY currency, total_minor DESC, LOWER(MIN(remark)) ASC`, rangeArgs...).Scan(&recurringRows).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	recurringCharges := make([]map[string]any, 0, len(recurringRows))
	for _, row := range recurringRows {
		recurringCharges = append(recurringCharges, map[string]any{
			"remark": row.Remark, "currency": row.Currency,
			"total": formatMinorAmount(row.Total, row.Currency), "transactionCount": row.Count,
			"average": formatMinorAmount(row.Average, row.Currency),
		})
	}

	categoryRangeSQL, _ := r.and("t.occurred_at_utc")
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
		WHERE t.kind='expense'`+categoryRangeSQL+`
		GROUP BY category, t.currency
		ORDER BY t.currency, total_minor DESC, category ASC`, rangeArgs...).Scan(&categoryRows).Error; err != nil {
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
			"total": formatMinorAmount(row.Total, row.Currency), "count": row.Count,
			"sharePercent": share,
		})
	}

	movementRangeSQL, _ := r.and("movements.posted_at_utc")
	var accountRows []struct {
		AccountName string `gorm:"column:account_name"`
		Currency    string `gorm:"column:currency"`
		NetMinor    int64  `gorm:"column:net_minor"`
	}
	if err := gdb.Raw(`
		SELECT a.name AS account_name, movements.currency,
		       -SUM(movements.signed_outflow_minor) AS net_minor
		FROM (`+accountMovementsSQL+`) AS movements
		JOIN accounts a ON a.id=movements.account_id
		WHERE 1=1`+movementRangeSQL+`
		GROUP BY movements.account_id, a.name, movements.currency
		ORDER BY a.name, movements.currency`, rangeArgs...).Scan(&accountRows).Error; err != nil {
		return nil, AssistantToolArtifact{}, err
	}
	accountCashflow := make([]map[string]any, 0, len(accountRows))
	for _, row := range accountRows {
		accountCashflow = append(accountCashflow, map[string]any{
			"account": row.AccountName, "currency": row.Currency,
			"netCashflow": formatMinorAmount(row.NetMinor, row.Currency),
		})
	}

	return map[string]any{
		"period":                r.payload(),
		"topDescriptions":       topDescriptions,
		"recurringCharges":      recurringCharges,
		"categoryConcentration": categoryConcentration,
		"accountCashflow":       accountCashflow,
	}, AssistantToolArtifact{ToolSummary: "Summarized spending drivers"}, nil
}
