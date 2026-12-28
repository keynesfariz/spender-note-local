package domain

import (
	"errors"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/glebarez/go-sqlite"
	"gorm.io/gorm"

	"cashnote/internal/db"
)

const paymentMethodSubquery = `(
	SELECT ee.payment_method_raw
	FROM transaction_sources ts
	JOIN email_extractions ee ON ee.email_id = ts.email_id
	WHERE ts.transaction_id = t.id
	  AND ee.payment_method_raw IS NOT NULL
	ORDER BY CASE WHEN ts.role = 'receipt' THEN 0 ELSE 1 END, ts.rowid ASC
	LIMIT 1
)`

type SpendingGroupRow struct {
	Key          string `gorm:"column:key" json:"key"`
	Label        string `gorm:"column:label" json:"label"`
	TotalMinor   int64  `gorm:"column:total_minor" json:"total_minor"`
	Count        int64  `gorm:"column:count" json:"count"`
	ExpenseMinor int64  `json:"expense_minor"`
	IncomeMinor  int64  `json:"income_minor"`
	NetMinor     int64  `json:"net_minor"`
	ExpenseCount int64  `json:"expense_count"`
	IncomeCount  int64  `json:"income_count"`
}

type DailySpendingPoint struct {
	Date         string `json:"date"`
	ExpenseMinor int64  `json:"expense_minor"`
	IncomeMinor  int64  `json:"income_minor"`
	NetMinor     int64  `json:"net_minor"`
}

type MonthlyTrendPoint struct {
	Month        string `json:"month"`
	ExpenseMinor int64  `json:"expense_minor"`
	IncomeMinor  int64  `json:"income_minor"`
	NetMinor     int64  `json:"net_minor"`
}

const trendMonths = 6

type MonthlySpendingSummary struct {
	Configured              bool                 `json:"configured"`
	Month                   *string              `json:"month"`
	Timezone                *string              `json:"timezone"`
	Currency                *string              `json:"currency"`
	StartUtc                *string              `json:"startUtc"`
	EndUtc                  *string              `json:"endUtc"`
	TotalSpentMinor         int64                `json:"totalSpentMinor"`
	IncomeMinor             int64                `json:"incomeMinor"`
	NetSpentMinor           int64                `json:"netSpentMinor"`
	CardPaymentsMinor       int64                `json:"cardPaymentsMinor"`
	ForeignCardPaymentCount int64                `json:"foreignCardPaymentCount"`
	TransactionCount        int64                `json:"transactionCount"`
	ForeignCurrencyCount    int64                `json:"foreignCurrencyCount"`
	ByCategory              []SpendingGroupRow   `json:"byCategory"`
	ByTag                   []SpendingGroupRow   `json:"byTag"`
	ByAccount               []SpendingGroupRow   `json:"byAccount"`
	DailySeries             []DailySpendingPoint `json:"dailySeries"`
	MonthlyTrend            []MonthlyTrendPoint  `json:"monthlyTrend"`
	SettledDays             int                  `json:"settledDays"`
	DailyAvgExpenseMinor    *int64               `json:"dailyAvgExpenseMinor"`
	DailyAvgNetMinor        *int64               `json:"dailyAvgNetMinor"`
}

type TransactionTagItem struct {
	ID   string `gorm:"column:id" json:"id"`
	Name string `gorm:"column:name" json:"name"`
}

type TransactionListItem struct {
	ID                     string               `json:"id"`
	SourceType             string               `json:"source_type"`
	Kind                   string               `json:"kind"`
	AccountID              *string              `json:"account_id"`
	AccountName            *string              `json:"account_name"`
	DestinationAccountID   *string              `json:"destination_account_id"`
	DestinationAccountName *string              `json:"destination_account_name"`
	DestinationAmountMinor *int64               `json:"destination_amount_minor"`
	DestinationCurrency    *string              `json:"destination_currency"`
	SourcePostedAtUtc      *string              `json:"source_posted_at_utc"`
	DestinationPostedAtUtc *string              `json:"destination_posted_at_utc"`
	PaymentMethodRaw       *string              `json:"payment_method_raw"`
	AmountMinor            int64                `json:"amount_minor"`
	Currency               string               `json:"currency"`
	OccurredAtUtc          string               `json:"occurred_at_utc"`
	Remark                 string               `json:"remark"`
	RemarkUserEdited       bool                 `json:"remark_user_edited"`
	Category               string               `json:"category"`
	Tags                   []TransactionTagItem `json:"tags"`
	ManualOverride         int                  `json:"manual_override"`
	Reviewed               int                  `json:"reviewed"`
	Note                   *string              `json:"note"`
	CreatedAtUtc           string               `json:"created_at_utc"`
	UpdatedAtUtc           string               `json:"updated_at_utc"`
	SourceCount            int                  `json:"sourceCount"`
	SourceRoles            []string             `json:"sourceRoles"`
	IsForeignCurrency      bool                 `json:"isForeignCurrency"`
}

type transactionLedgerRow struct {
	ID                     string  `gorm:"column:id"`
	SourceType             string  `gorm:"column:source_type"`
	AccountID              *string `gorm:"column:account_id"`
	AccountName            *string `gorm:"column:account_name"`
	Kind                   string  `gorm:"column:kind"`
	DestinationAccountID   *string `gorm:"column:destination_account_id"`
	DestinationAccountName *string `gorm:"column:destination_account_name"`
	DestinationAmountMinor *int64  `gorm:"column:destination_amount_minor"`
	DestinationCurrency    *string `gorm:"column:destination_currency"`
	SourcePostedAtUtc      *string `gorm:"column:source_posted_at_utc"`
	DestinationPostedAtUtc *string `gorm:"column:destination_posted_at_utc"`
	PaymentMethodRaw       *string `gorm:"column:payment_method_raw"`
	AmountMinor            int64   `gorm:"column:amount_minor"`
	Currency               string  `gorm:"column:currency"`
	OccurredAtUtc          string  `gorm:"column:occurred_at_utc"`
	Remark                 string  `gorm:"column:remark"`
	RemarkUserEdited       bool    `gorm:"column:remark_user_edited"`
	Category               string  `gorm:"column:category"`
	ManualOverride         int     `gorm:"column:manual_override"`
	Reviewed               int     `gorm:"column:reviewed"`
	Note                   *string `gorm:"column:note"`
	CreatedAtUtc           string  `gorm:"column:created_at_utc"`
	UpdatedAtUtc           string  `gorm:"column:updated_at_utc"`
}

func (r transactionLedgerRow) listItem(paymentMethod *string, tags []TransactionTagItem, roles []string, isForeign bool) TransactionListItem {
	return TransactionListItem{
		ID:                     r.ID,
		SourceType:             r.SourceType,
		AccountID:              r.AccountID,
		AccountName:            r.AccountName,
		Kind:                   r.Kind,
		DestinationAccountID:   r.DestinationAccountID,
		DestinationAccountName: r.DestinationAccountName,
		DestinationAmountMinor: r.DestinationAmountMinor,
		DestinationCurrency:    r.DestinationCurrency,
		SourcePostedAtUtc:      r.SourcePostedAtUtc,
		DestinationPostedAtUtc: r.DestinationPostedAtUtc,
		PaymentMethodRaw:       paymentMethod,
		AmountMinor:            r.AmountMinor,
		Currency:               r.Currency,
		OccurredAtUtc:          r.OccurredAtUtc,
		Remark:                 r.Remark,
		RemarkUserEdited:       r.RemarkUserEdited,
		Category:               r.Category,
		Tags:                   tags,
		ManualOverride:         r.ManualOverride,
		Reviewed:               r.Reviewed,
		Note:                   r.Note,
		CreatedAtUtc:           r.CreatedAtUtc,
		UpdatedAtUtc:           r.UpdatedAtUtc,
		SourceCount:            len(roles),
		SourceRoles:            roles,
		IsForeignCurrency:      isForeign,
	}
}

func getLocaleConfig(gdb *gorm.DB) (tz *string, cur *string, err error) {
	var s db.AppSetting
	err = gdb.Select("timezone, currency").First(&s, 1).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil, nil
		}
		return nil, nil, err
	}
	return s.Timezone, s.Currency, nil
}

func GetMonthlySpendingSummary(gdb *gorm.DB, monthParam string) (*MonthlySpendingSummary, error) {
	return GetFilteredMonthlySpendingSummary(gdb, monthParam, "", "")
}

type summaryTxRow struct {
	ID            string  `gorm:"column:id"`
	Kind          string  `gorm:"column:kind"`
	AmountMinor   int64   `gorm:"column:amount_minor"`
	Currency      string  `gorm:"column:currency"`
	Category      string  `gorm:"column:category"`
	AccountID     *string `gorm:"column:account_id"`
	AccountName   *string `gorm:"column:account_name"`
	OccurredAtUtc string  `gorm:"column:occurred_at_utc"`
}

type spendingWindow struct {
	selected      time.Time
	loc           *time.Location
	monthBounds   []string
	trendStartUtc string
	startUtc      string
	endUtc        string
	initialTrend  []MonthlyTrendPoint
}

type spendingAggregation struct {
	expenses        int64
	income          int64
	cardPayments    int64
	localCount      int64
	foreignCount    int64
	foreignPayments int64
	catMap          map[string]*SpendingGroupRow
	acctMap         map[string]*SpendingGroupRow
	daily           []DailySpendingPoint
	trend           []MonthlyTrendPoint
	entries         map[string]summaryTxRow
	entryIDs        []string
}

func buildSpendingWindow(month string, loc *time.Location) (spendingWindow, error) {
	selected, err := time.Parse("2006-01", month)
	if err != nil {
		return spendingWindow{}, err
	}
	trendStart := time.Date(selected.Year(), selected.Month()-(trendMonths-1), 1, 0, 0, 0, 0, time.UTC)
	monthBounds := make([]string, trendMonths+1)
	trend := make([]MonthlyTrendPoint, trendMonths)
	for i := 0; i < trendMonths; i++ {
		m := trendStart.AddDate(0, i, 0)
		trend[i] = MonthlyTrendPoint{Month: m.Format("2006-01")}
		monthBounds[i] = ToUtcIsoSeconds(time.Date(m.Year(), m.Month(), 1, 0, 0, 0, 0, loc))
	}
	nextMonth := selected.AddDate(0, 1, 0)
	monthBounds[trendMonths] = ToUtcIsoSeconds(time.Date(nextMonth.Year(), nextMonth.Month(), 1, 0, 0, 0, 0, loc))
	return spendingWindow{
		selected:      selected,
		loc:           loc,
		monthBounds:   monthBounds,
		trendStartUtc: monthBounds[0],
		startUtc:      monthBounds[trendMonths-1],
		endUtc:        monthBounds[trendMonths],
		initialTrend:  trend,
	}, nil
}

const summaryTxRowsInRange = `
	SELECT
		t.id,
		t.kind,
		CASE WHEN t.kind = 'transfer' THEN t.destination_amount_minor ELSE t.amount_minor END AS amount_minor,
		CASE WHEN t.kind = 'transfer' THEN t.destination_currency ELSE t.currency END AS currency,
		c.name AS category, t.account_id, a.name AS account_name, t.occurred_at_utc
	FROM transactions t
	CROSS JOIN categories c ON c.id = t.category_id
	LEFT JOIN accounts a ON a.id = t.account_id
	LEFT JOIN accounts destination ON destination.id = t.destination_account_id
	WHERE t.occurred_at_utc >= ? AND t.occurred_at_utc < ?`

func fetchSummaryTxRows(gdb *gorm.DB, window spendingWindow, currency, category, tag string) ([]summaryTxRow, error) {
	if category == "" && strings.TrimSpace(tag) == "" {
		rows, err := fetchUnfilteredSummaryTxRows(gdb, window, currency)
		var sqliteErr *sqlite.Error
		// SQLite rejects a SUM overflow. Keep the original Go accumulation for that case.
		if !errors.As(err, &sqliteErr) || !strings.Contains(sqliteErr.Error(), "integer overflow") {
			return rows, err
		}
	}

	var rows []summaryTxRow
	conds, args := transactionTaxonomyFilters(category, tag)
	entryConditions := append([]string{"t.kind IN ('expense', 'income')"}, conds...)
	queryArgs := append([]any{window.trendStartUtc, window.endUtc}, args...)
	queryArgs = append(queryArgs, window.startUtc)
	if err := gdb.Raw(summaryTxRowsInRange+`
		AND ((`+strings.Join(entryConditions, " AND ")+`) OR (t.kind = 'transfer' AND destination.type = 'credit_card' AND t.occurred_at_utc >= ?))`,
		queryArgs...,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

func fetchUnfilteredSummaryTxRows(gdb *gorm.DB, window spendingWindow, currency string) ([]summaryTxRow, error) {
	// Count crossed month boundaries to give each historical row a month bucket.
	// MIN(occurred_at_utc) gives Go a timestamp inside the bucket for trend aggregation.
	monthBounds := window.monthBounds[1 : trendMonths-1]
	monthBucket := "0" + strings.Repeat(" + (t.occurred_at_utc >= ?)", len(monthBounds))
	args := []any{window.startUtc, window.endUtc, currency, window.trendStartUtc, window.startUtc, currency}
	for _, bound := range monthBounds {
		args = append(args, bound)
	}

	var rows []summaryTxRow
	if err := gdb.Raw(summaryTxRowsInRange+`
		AND (t.kind IN ('expense', 'income') OR (t.kind = 'transfer' AND destination.type = 'credit_card'))
		UNION ALL
		SELECT '', t.kind, SUM(t.amount_minor), ?, '', NULL, NULL, MIN(t.occurred_at_utc)
		FROM transactions t
		CROSS JOIN categories c ON c.id = t.category_id
		WHERE t.occurred_at_utc >= ? AND t.occurred_at_utc < ?
		  AND t.currency = ? AND t.kind IN ('expense', 'income')
		GROUP BY t.kind, (`+monthBucket+`)`,
		args...,
	).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

func initDailySpendingSeries(selected time.Time) []DailySpendingPoint {
	daily := []DailySpendingPoint{}
	for d := time.Date(selected.Year(), selected.Month(), 1, 0, 0, 0, 0, time.UTC); d.Month() == selected.Month(); d = d.AddDate(0, 0, 1) {
		daily = append(daily, DailySpendingPoint{Date: d.Format("2006-01-02")})
	}
	return daily
}

func addSpendingGroupRow(m map[string]*SpendingGroupRow, key, label string, r summaryTxRow) {
	g, ok := m[key]
	if !ok {
		g = &SpendingGroupRow{Key: key, Label: label}
		m[key] = g
	}
	if r.Kind == "income" {
		g.IncomeMinor += r.AmountMinor
		g.IncomeCount++
	} else {
		g.ExpenseMinor += r.AmountMinor
		g.ExpenseCount++
		g.TotalMinor += r.AmountMinor
		g.Count++
	}
	g.NetMinor = g.ExpenseMinor - g.IncomeMinor
}

func recordTrendPoint(trend []MonthlyTrendPoint, monthBounds []string, occurredAtUtc string, expenseAmount, incomeAmount int64) {
	for i := 0; i < len(trend); i++ {
		if occurredAtUtc >= monthBounds[i] && occurredAtUtc < monthBounds[i+1] {
			p := &trend[i]
			p.ExpenseMinor += expenseAmount
			p.IncomeMinor += incomeAmount
			p.NetMinor = p.ExpenseMinor - p.IncomeMinor
			return
		}
	}
}

func recordDailyPoint(daily []DailySpendingPoint, loc *time.Location, occurredAtUtc string, expenseAmount, incomeAmount int64) error {
	at, err := time.Parse(time.RFC3339, occurredAtUtc)
	if err != nil {
		return err
	}
	if dayIdx := at.In(loc).Day() - 1; dayIdx >= 0 && dayIdx < len(daily) {
		p := &daily[dayIdx]
		p.ExpenseMinor += expenseAmount
		p.IncomeMinor += incomeAmount
		p.NetMinor = p.ExpenseMinor - p.IncomeMinor
	}
	return nil
}

func accountGroupKeyAndLabel(r summaryTxRow) (string, string) {
	aKey := "unassigned"
	if r.AccountID != nil && *r.AccountID != "" {
		aKey = *r.AccountID
	}
	aLabel := "Unassigned"
	if r.AccountName != nil && *r.AccountName != "" {
		aLabel = *r.AccountName
	}
	return aKey, aLabel
}

func aggregateSpendingRows(rows []summaryTxRow, window spendingWindow, currency string) (*spendingAggregation, error) {
	trend := make([]MonthlyTrendPoint, len(window.initialTrend))
	copy(trend, window.initialTrend)

	agg := &spendingAggregation{
		catMap:   map[string]*SpendingGroupRow{},
		acctMap:  map[string]*SpendingGroupRow{},
		daily:    initDailySpendingSeries(window.selected),
		trend:    trend,
		entries:  make(map[string]summaryTxRow),
		entryIDs: make([]string, 0),
	}

	for _, r := range rows {
		inSelected := r.OccurredAtUtc >= window.startUtc
		if r.Kind == "transfer" {
			if !inSelected {
				continue
			}
			if r.Currency == currency {
				agg.cardPayments += r.AmountMinor
			} else {
				agg.foreignPayments++
			}
			continue
		}
		if r.Currency != currency {
			if inSelected {
				agg.foreignCount++
			}
			continue
		}
		expenseAmount, incomeAmount := r.AmountMinor, int64(0)
		if r.Kind == "income" {
			expenseAmount, incomeAmount = 0, r.AmountMinor
		}
		recordTrendPoint(agg.trend, window.monthBounds, r.OccurredAtUtc, expenseAmount, incomeAmount)
		if !inSelected {
			continue
		}
		if err := recordDailyPoint(agg.daily, window.loc, r.OccurredAtUtc, expenseAmount, incomeAmount); err != nil {
			return nil, err
		}

		agg.localCount++
		agg.expenses += expenseAmount
		agg.income += incomeAmount
		agg.entries[r.ID] = r
		agg.entryIDs = append(agg.entryIDs, r.ID)

		addSpendingGroupRow(agg.catMap, r.Category, r.Category, r)
		aKey, aLabel := accountGroupKeyAndLabel(r)
		addSpendingGroupRow(agg.acctMap, aKey, aLabel, r)
	}

	return agg, nil
}

func aggregateTagGroups(entryIDs []string, entries map[string]summaryTxRow, tagsByTx map[string][]TransactionTagItem) map[string]*SpendingGroupRow {
	tagMap := map[string]*SpendingGroupRow{}
	for _, txID := range entryIDs {
		tags := tagsByTx[txID]
		if len(tags) == 0 {
			addSpendingGroupRow(tagMap, "untagged", "Untagged", entries[txID])
			continue
		}
		for _, tg := range tags {
			addSpendingGroupRow(tagMap, tg.ID, tg.Name, entries[txID])
		}
	}
	return tagMap
}

func sortSpendingGroups(m map[string]*SpendingGroupRow) []SpendingGroupRow {
	res := make([]SpendingGroupRow, 0, len(m))
	for _, g := range m {
		res = append(res, *g)
	}
	sort.Slice(res, func(i, j int) bool {
		if res[i].TotalMinor != res[j].TotalMinor {
			return res[i].TotalMinor > res[j].TotalMinor
		}
		if res[i].Label != res[j].Label {
			return res[i].Label < res[j].Label
		}
		return res[i].Key < res[j].Key
	})
	return res
}

func computeDailyAverages(month string, daily []DailySpendingPoint, loc *time.Location, now time.Time) (int, *int64, *int64) {
	nowLocal := now.In(loc)
	currentMonth := nowLocal.Format("2006-01")

	var settledDays int
	switch {
	case month > currentMonth:
		return 0, nil, nil
	case month < currentMonth:
		settledDays = len(daily)
	default:
		settledDays = nowLocal.Day() - 1
		if settledDays > len(daily) {
			settledDays = len(daily)
		}
	}
	if settledDays <= 0 {
		return 0, nil, nil
	}

	var expenseSum, netSum int64
	for i := 0; i < settledDays; i++ {
		expenseSum += daily[i].ExpenseMinor
		netSum += daily[i].NetMinor
	}
	avgExpense := int64(math.Round(float64(expenseSum) / float64(settledDays)))
	avgNet := int64(math.Round(float64(netSum) / float64(settledDays)))
	return settledDays, &avgExpense, &avgNet
}

func GetFilteredMonthlySpendingSummary(gdb *gorm.DB, monthParam, category, tag string) (*MonthlySpendingSummary, error) {
	return getFilteredMonthlySpendingSummaryAt(gdb, monthParam, category, tag, time.Now())
}

func getFilteredMonthlySpendingSummaryAt(gdb *gorm.DB, monthParam, category, tag string, now time.Time) (*MonthlySpendingSummary, error) {
	tzPtr, curPtr, err := getLocaleConfig(gdb)
	if err != nil {
		return nil, err
	}
	if tzPtr == nil || *tzPtr == "" || curPtr == nil || *curPtr == "" {
		return &MonthlySpendingSummary{
			Configured:   false,
			Timezone:     tzPtr,
			Currency:     curPtr,
			ByCategory:   []SpendingGroupRow{},
			ByTag:        []SpendingGroupRow{},
			ByAccount:    []SpendingGroupRow{},
			DailySeries:  []DailySpendingPoint{},
			MonthlyTrend: []MonthlyTrendPoint{},
		}, nil
	}
	tz := *tzPtr
	currency := *curPtr

	loc, err := LoadTimezone(tz)
	if err != nil {
		return nil, err
	}
	month := strings.TrimSpace(monthParam)
	if month == "" {
		month = now.In(loc).Format("2006-01")
	}
	window, err := buildSpendingWindow(month, loc)
	if err != nil {
		return nil, err
	}

	rows, err := fetchSummaryTxRows(gdb, window, currency, category, tag)
	if err != nil {
		return nil, err
	}

	agg, err := aggregateSpendingRows(rows, window, currency)
	if err != nil {
		return nil, err
	}

	tagMap := map[string]*SpendingGroupRow{}
	if len(agg.entryIDs) > 0 {
		tagsByTx, err := loadTransactionTagsByTxID(gdb, agg.entryIDs)
		if err != nil {
			return nil, err
		}
		tagMap = aggregateTagGroups(agg.entryIDs, agg.entries, tagsByTx)
	}

	startUtc := window.startUtc
	endUtc := window.endUtc
	settledDays, dailyAvgExpense, dailyAvgNet := computeDailyAverages(month, agg.daily, loc, now)
	return &MonthlySpendingSummary{
		Configured:              true,
		Month:                   &month,
		Timezone:                &tz,
		Currency:                &currency,
		StartUtc:                &startUtc,
		EndUtc:                  &endUtc,
		TotalSpentMinor:         agg.expenses,
		IncomeMinor:             agg.income,
		NetSpentMinor:           agg.expenses - agg.income,
		CardPaymentsMinor:       agg.cardPayments,
		ForeignCardPaymentCount: agg.foreignPayments,
		TransactionCount:        agg.localCount + agg.foreignCount,
		ForeignCurrencyCount:    agg.foreignCount,
		ByCategory:              sortSpendingGroups(agg.catMap),
		ByTag:                   sortSpendingGroups(tagMap),
		ByAccount:               sortSpendingGroups(agg.acctMap),
		DailySeries:             agg.daily,
		MonthlyTrend:            agg.trend,
		SettledDays:             settledDays,
		DailyAvgExpenseMinor:    dailyAvgExpense,
		DailyAvgNetMinor:        dailyAvgNet,
	}, nil
}

func loadTransactionTagsByTxID(gdb *gorm.DB, txIDs []string) (map[string][]TransactionTagItem, error) {
	tagsByTx := make(map[string][]TransactionTagItem, len(txIDs))
	if len(txIDs) == 0 {
		return tagsByTx, nil
	}
	type txTagRow struct {
		TransactionID string `gorm:"column:transaction_id"`
		TagID         string `gorm:"column:tag_id"`
		TagName       string `gorm:"column:tag_name"`
	}
	var tagRows []txTagRow
	if err := gdb.Raw(`
		SELECT tt.transaction_id, tg.id AS tag_id, tg.name AS tag_name
		FROM transaction_tags tt
		JOIN tags tg ON tg.id = tt.tag_id
		WHERE tt.transaction_id IN ?
		ORDER BY LOWER(tg.name) ASC, tg.id ASC`, txIDs).Scan(&tagRows).Error; err != nil {
		return nil, err
	}
	for _, tr := range tagRows {
		tagsByTx[tr.TransactionID] = append(tagsByTx[tr.TransactionID], TransactionTagItem{
			ID:   tr.TagID,
			Name: tr.TagName,
		})
	}
	return tagsByTx, nil
}

func transactionTaxonomyFilters(category, tag string) ([]string, []any) {
	var conds []string
	var args []any
	if category != "" {
		conds = append(conds, "t.category_id = (SELECT id FROM categories WHERE name = ?)")
		args = append(args, category)
	}
	if t := strings.TrimSpace(tag); t != "" {
		if t == "__untagged__" {
			conds = append(conds, `NOT EXISTS (
			SELECT 1
			FROM transaction_tags tt
			WHERE tt.transaction_id = t.id
		)`)
		} else {
			conds = append(conds, `t.id IN (
			SELECT tt.transaction_id
			FROM transaction_tags tt
			WHERE tt.tag_id IN (
				SELECT tg.id FROM tags tg WHERE tg.normalized_name = ? OR tg.id = ?
			)
		)`)
			args = append(args, strings.ToLower(t), t)
		}
	}
	return conds, args
}

type ListTransactionsParams struct {
	DestinationAccountType string
	LedgerRange            string
	Month                  string
	StartDate              string
	EndDate                string
	Category               string
	Tag                    string
	AccountID              string
	Kind                   string
	SourceType             string
	Search                 string
	Sort                   string
	UnreviewedOnly         bool
	UntaggedOnly           bool
	UncategorizedOnly      bool
	MinAmountMinor         *int64
	MaxAmountMinor         *int64
	Page                   int
	PageSize               int
}

type LedgerScope struct {
	Configured bool   `json:"configured"`
	Timezone   string `json:"timezone"`
	Today      string `json:"today"`
	NextDayUtc string `json:"nextDayUtc"`
	StartDate  string `json:"startDate"`
	EndDate    string `json:"endDate"`
}

type PaginatedTransactionsResponse struct {
	Ledger                 *LedgerScope          `json:"ledger,omitempty"`
	Items                  []TransactionListItem `json:"items"`
	TotalCount             int64                 `json:"totalCount"`
	Page                   int                   `json:"page"`
	PageSize               int                   `json:"pageSize"`
	TotalInRangeCount      int64                 `json:"totalInRangeCount"`
	UnreviewedInRangeCount int64                 `json:"unreviewedInRangeCount"`
	TotalGhostCount        int64                 `json:"totalGhostCount"`
}

func buildTransactionFilterClause(params ListTransactionsParams, tz string) (rangeConds []string, rangeArgs []any, conds []string, args []any, err error) {
	if strings.TrimSpace(params.StartDate) != "" || strings.TrimSpace(params.EndDate) != "" {
		startUtc, endUtc, err := GetDateRangeUtcBounds(params.StartDate, params.EndDate, tz)
		if err != nil {
			return nil, nil, nil, nil, err
		}
		rangeConds = append(rangeConds, "t.occurred_at_utc >= ? AND t.occurred_at_utc < ?")
		rangeArgs = append(rangeArgs, startUtc, endUtc)
	} else if strings.TrimSpace(params.Month) != "" {
		startUtc, endUtc, err := GetMonthUtcBounds(params.Month, tz)
		if err != nil {
			return nil, nil, nil, nil, err
		}
		rangeConds = append(rangeConds, "t.occurred_at_utc >= ? AND t.occurred_at_utc < ?")
		rangeArgs = append(rangeArgs, startUtc, endUtc)
	}

	conds = append([]string{}, rangeConds...)
	args = append([]any{}, rangeArgs...)

	taxonomyConds, taxonomyArgs := transactionTaxonomyFilters(params.Category, params.Tag)
	conds = append(conds, taxonomyConds...)
	args = append(args, taxonomyArgs...)
	if params.UntaggedOnly {
		conds = append(conds, "NOT EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = t.id)")
	}
	if params.UncategorizedOnly {
		conds = append(conds, "(TRIM(COALESCE(t.category_id, '')) = '' OR NOT EXISTS (SELECT 1 FROM categories c WHERE c.id = t.category_id))")
	}
	if params.MinAmountMinor != nil {
		conds = append(conds, "t.amount_minor >= ?")
		args = append(args, *params.MinAmountMinor)
	}
	if params.MaxAmountMinor != nil {
		conds = append(conds, "t.amount_minor <= ?")
		args = append(args, *params.MaxAmountMinor)
	}
	if params.Kind != "" {
		switch params.Kind {
		case "expense", "income", "transfer":
			conds = append(conds, "t.kind = ?")
			args = append(args, params.Kind)
		default:
			return nil, nil, nil, nil, errors.New("Invalid transaction kind.")
		}
	}
	if src := strings.TrimSpace(params.SourceType); src != "" && src != "all" {
		switch src {
		case "gmail", "manual":
			conds = append(conds, "t.source_type = ?")
			args = append(args, src)
		default:
			return nil, nil, nil, nil, errors.New("Invalid transaction source.")
		}
	}
	if destinationType := strings.TrimSpace(params.DestinationAccountType); destinationType != "" {
		if destinationType != "credit_card" {
			return nil, nil, nil, nil, errors.New("Invalid destination account type.")
		}
		conds = append(conds, "EXISTS (SELECT 1 FROM accounts WHERE accounts.id = t.destination_account_id AND accounts.type = ?)")
		args = append(args, destinationType)
	}
	if params.AccountID != "" && params.AccountID != "all" {
		if params.AccountID == "unassigned" {
			conds = append(conds, "t.account_id IS NULL")
		} else {
			conds = append(conds, "(t.account_id = ? OR t.destination_account_id = ?)")
			args = append(args, params.AccountID, params.AccountID)
		}
	}
	if q := strings.TrimSpace(params.Search); q != "" {
		like := "%" + strings.ToLower(q) + "%"
		conds = append(conds, "(LOWER(t.remark) LIKE ? OR LOWER(COALESCE(t.note, '')) LIKE ?)")
		args = append(args, like, like)
	}
	if params.UnreviewedOnly {
		conds = append(conds, "t.reviewed = 0")
	}
	return rangeConds, rangeArgs, conds, args, nil
}

type transactionListQuery struct {
	rangeWhere  string
	rangeArgs   []any
	whereClause string
	args        []any
	orderBy     string
}

const (
	sortDirectionAsc  = "ASC"
	sortDirectionDesc = "DESC"
)

type transactionSortSpec struct {
	amountDir string // empty when sorting by date only
	dateDir   string // applies to occurred_at_utc, created_at_utc, and id
}

func (s transactionSortSpec) orderBy() string {
	dateClause := "t.occurred_at_utc " + s.dateDir + ", t.created_at_utc " + s.dateDir + ", t.id " + s.dateDir
	if s.amountDir == "" {
		return dateClause
	}
	return "t.amount_minor " + s.amountDir + ", " + dateClause
}

func flipSortDirection(direction string) string {
	if direction == sortDirectionDesc {
		return sortDirectionAsc
	}
	return sortDirectionDesc
}

func (s transactionSortSpec) reversed() transactionSortSpec {
	reversed := transactionSortSpec{dateDir: flipSortDirection(s.dateDir)}
	if s.amountDir != "" {
		reversed.amountDir = flipSortDirection(s.amountDir)
	}
	return reversed
}

type neighborSide int

const (
	nextNeighbor neighborSide = iota
	previousNeighbor
)

// keyAfterOp returns the strict comparison that selects rows appearing after
// the current row in a key ordered by direction.
func keyAfterOp(direction string) string {
	if direction == sortDirectionAsc {
		return ">"
	}
	return "<"
}

// scanSpecFor returns the ordering to scan when looking for the adjacent row
// on side. Scanning for the previous row is the next row in reversed order.
func (s transactionSortSpec) scanSpecFor(side neighborSide) transactionSortSpec {
	if side == previousNeighbor {
		return s.reversed()
	}
	return s
}

// neighborPredicate builds the keyset condition for the row on side of
// current in this sort order.
func (s transactionSortSpec) neighborPredicate(side neighborSide, current TransactionListItem) (string, []any) {
	scanSpec := s.scanSpecFor(side)
	dateOp := keyAfterOp(scanSpec.dateDir)
	datePredicate := `(t.occurred_at_utc ` + dateOp + ` ? OR (t.occurred_at_utc = ? AND t.created_at_utc ` + dateOp + ` ?) OR (t.occurred_at_utc = ? AND t.created_at_utc = ? AND t.id ` + dateOp + ` ?))`
	dateArgs := []any{
		current.OccurredAtUtc,
		current.OccurredAtUtc, current.CreatedAtUtc,
		current.OccurredAtUtc, current.CreatedAtUtc, current.ID,
	}
	if scanSpec.amountDir == "" {
		return datePredicate, dateArgs
	}
	amountOp := keyAfterOp(scanSpec.amountDir)
	predicate := `(t.amount_minor ` + amountOp + ` ? OR (t.amount_minor = ? AND ` + datePredicate + `))`
	args := append([]any{current.AmountMinor, current.AmountMinor}, dateArgs...)
	return predicate, args
}

func resolveTransactionSortSpec(sortKey string) (transactionSortSpec, error) {
	switch strings.TrimSpace(sortKey) {
	case "", "newest":
		return transactionSortSpec{dateDir: sortDirectionDesc}, nil
	case "oldest":
		return transactionSortSpec{dateDir: sortDirectionAsc}, nil
	case "amount_desc":
		return transactionSortSpec{amountDir: sortDirectionDesc, dateDir: sortDirectionDesc}, nil
	case "amount_asc":
		return transactionSortSpec{amountDir: sortDirectionAsc, dateDir: sortDirectionDesc}, nil
	default:
		return transactionSortSpec{}, &ValidationError{Message: "Invalid transaction sort."}
	}
}

type rangeStatsRow struct {
	TotalInRange      int64 `gorm:"column:total_in_range"`
	UnreviewedInRange int64 `gorm:"column:unreviewed_in_range"`
}

func normalizePagination(page, pageSize int) (int, int) {
	if page < 1 {
		page = 1
	}
	if pageSize <= 0 {
		pageSize = 25
	}
	if pageSize > 100 {
		pageSize = 100
	}
	return page, pageSize
}

func resolveLedgerScope(params *ListTransactionsParams, tz string, now time.Time) (*LedgerScope, error) {
	if params.LedgerRange == "" {
		return nil, nil
	}
	loc, err := LoadTimezone(tz)
	if err != nil {
		return nil, err
	}
	local := now.In(loc)
	nextDay := localDayStart(local.Year(), local.Month(), local.Day()+1, loc)
	ledger := &LedgerScope{
		Configured: true,
		Timezone:   tz,
		Today:      local.Format(time.DateOnly),
		NextDayUtc: ToUtcIsoSeconds(nextDay),
	}
	if params.LedgerRange == "dates" {
		if params.StartDate == "" {
			params.StartDate = ledger.Today
		}
		if params.EndDate == "" {
			params.EndDate = params.StartDate
		}
		ledger.StartDate, ledger.EndDate = params.StartDate, params.EndDate
	}
	return ledger, nil
}

func buildTransactionListQuery(params ListTransactionsParams, tz string) (transactionListQuery, error) {
	sortSpec, err := resolveTransactionSortSpec(params.Sort)
	if err != nil {
		return transactionListQuery{}, err
	}
	rangeConds, rangeArgs, conds, args, err := buildTransactionFilterClause(params, tz)
	if err != nil {
		return transactionListQuery{}, err
	}
	q := transactionListQuery{
		rangeArgs: rangeArgs,
		args:      args,
		orderBy:   sortSpec.orderBy(),
	}
	if len(rangeConds) > 0 {
		q.rangeWhere = "WHERE " + strings.Join(rangeConds, " AND ")
	}
	if len(conds) > 0 {
		q.whereClause = "WHERE " + strings.Join(conds, " AND ")
	}
	return q, nil
}

func fetchTransactionCounts(gdb *gorm.DB, q transactionListQuery) (rangeStatsRow, int64, error) {
	var rangeStats rangeStatsRow
	if err := gdb.Raw(`
		SELECT
			COUNT(*) AS total_in_range,
			COALESCE(SUM(CASE WHEN t.reviewed = 0 THEN 1 ELSE 0 END), 0) AS unreviewed_in_range
		FROM transactions t
		`+q.rangeWhere, q.rangeArgs...,
	).Scan(&rangeStats).Error; err != nil {
		return rangeStatsRow{}, 0, err
	}

	totalCount := rangeStats.TotalInRange
	if q.whereClause != q.rangeWhere {
		if err := gdb.Raw(`SELECT COUNT(*) FROM transactions t `+q.whereClause, q.args...).Scan(&totalCount).Error; err != nil {
			return rangeStatsRow{}, 0, err
		}
	}
	return rangeStats, totalCount, nil
}

func transactionPageQuerySQL(q transactionListQuery) string {
	return `
		SELECT
			t.*, c.name AS category,
			a.name AS account_name, destination.name AS destination_account_name
		FROM transactions t
		CROSS JOIN categories c ON c.id = t.category_id
		LEFT JOIN accounts a ON a.id = t.account_id
		LEFT JOIN accounts destination ON destination.id = t.destination_account_id
		` + q.whereClause + `
		ORDER BY ` + q.orderBy + `
		LIMIT ? OFFSET ?`
}

func fetchTransactionPageRows(gdb *gorm.DB, q transactionListQuery, limit, offset int) ([]transactionLedgerRow, error) {
	pageArgs := append(append([]any{}, q.args...), limit, offset)
	var rows []transactionLedgerRow
	if err := gdb.Raw(transactionPageQuerySQL(q), pageArgs...).Scan(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

func loadTransactionSourcesByTxID(gdb *gorm.DB, txIDs []string) (map[string][]string, map[string]*string, error) {
	rolesByTx := map[string][]string{}
	pmByTx := map[string]*string{}
	if len(txIDs) == 0 {
		return rolesByTx, pmByTx, nil
	}
	type pageSourceRow struct {
		TransactionID    string  `gorm:"column:transaction_id"`
		Role             string  `gorm:"column:role"`
		PaymentMethodRaw *string `gorm:"column:payment_method_raw"`
	}
	var srcRows []pageSourceRow
	if err := gdb.Raw(`
		SELECT ts.transaction_id, ts.role, ee.payment_method_raw
		FROM transaction_sources ts
		LEFT JOIN email_extractions ee ON ee.email_id = ts.email_id
		WHERE ts.transaction_id IN ?
		ORDER BY ts.rowid ASC`, txIDs).Scan(&srcRows).Error; err != nil {
		return nil, nil, err
	}
	pmIsReceiptByTx := map[string]bool{}
	for _, s := range srcRows {
		rolesByTx[s.TransactionID] = append(rolesByTx[s.TransactionID], s.Role)
		if s.PaymentMethodRaw != nil {
			if s.Role == "receipt" && !pmIsReceiptByTx[s.TransactionID] {
				v := *s.PaymentMethodRaw
				pmByTx[s.TransactionID] = &v
				pmIsReceiptByTx[s.TransactionID] = true
			} else if _, exists := pmByTx[s.TransactionID]; !exists {
				v := *s.PaymentMethodRaw
				pmByTx[s.TransactionID] = &v
			}
		}
	}
	return rolesByTx, pmByTx, nil
}

func mapTransactionListItems(
	rows []transactionLedgerRow,
	rolesByTx map[string][]string,
	pmByTx map[string]*string,
	tagsByTx map[string][]TransactionTagItem,
	currency string,
) []TransactionListItem {
	out := make([]TransactionListItem, 0, len(rows))
	for _, r := range rows {
		roles := rolesByTx[r.ID]
		if roles == nil {
			roles = []string{}
		}
		tags := tagsByTx[r.ID]
		if tags == nil {
			tags = []TransactionTagItem{}
		}
		out = append(out, r.listItem(pmByTx[r.ID], tags, roles, r.Currency != currency))
	}
	return out
}

func ListTransactions(gdb *gorm.DB, params ListTransactionsParams) (*PaginatedTransactionsResponse, error) {
	return listTransactionsAt(gdb, params, time.Now())
}

func listTransactionsAt(gdb *gorm.DB, params ListTransactionsParams, now time.Time) (*PaginatedTransactionsResponse, error) {
	page, pageSize := normalizePagination(params.Page, params.PageSize)
	if _, err := resolveTransactionSortSpec(params.Sort); err != nil {
		return nil, err
	}

	tzPtr, curPtr, err := getLocaleConfig(gdb)
	if err != nil {
		return nil, err
	}
	if tzPtr == nil || *tzPtr == "" || curPtr == nil || *curPtr == "" {
		var ledger *LedgerScope
		if params.LedgerRange != "" {
			ledger = &LedgerScope{}
		}
		return &PaginatedTransactionsResponse{
			Ledger:   ledger,
			Items:    []TransactionListItem{},
			Page:     page,
			PageSize: pageSize,
		}, nil
	}
	tz := *tzPtr
	currency := *curPtr

	ledger, err := resolveLedgerScope(&params, tz, now)
	if err != nil {
		return nil, err
	}

	listQuery, err := buildTransactionListQuery(params, tz)
	if err != nil {
		return nil, err
	}

	rangeStats, totalCount, err := fetchTransactionCounts(gdb, listQuery)
	if err != nil {
		return nil, err
	}

	rows, err := fetchTransactionPageRows(gdb, listQuery, pageSize, (page-1)*pageSize)
	if err != nil {
		return nil, err
	}

	var rolesByTx map[string][]string
	var pmByTx map[string]*string
	var tagsByTx map[string][]TransactionTagItem
	if len(rows) > 0 {
		txIDs := make([]string, len(rows))
		for i, r := range rows {
			txIDs[i] = r.ID
		}
		rolesByTx, pmByTx, err = loadTransactionSourcesByTxID(gdb, txIDs)
		if err != nil {
			return nil, err
		}
		tagsByTx, err = loadTransactionTagsByTxID(gdb, txIDs)
		if err != nil {
			return nil, err
		}
	}

	out := mapTransactionListItems(rows, rolesByTx, pmByTx, tagsByTx, currency)

	var skippedCount int64
	if err := gdb.Raw(`SELECT COUNT(*) ` + eligibleSkippedDraftBase).Scan(&skippedCount).Error; err != nil {
		return nil, err
	}

	return &PaginatedTransactionsResponse{
		Ledger:                 ledger,
		Items:                  out,
		TotalCount:             totalCount,
		Page:                   page,
		PageSize:               pageSize,
		TotalInRangeCount:      rangeStats.TotalInRange,
		UnreviewedInRangeCount: rangeStats.UnreviewedInRange,
		TotalGhostCount:        skippedCount,
	}, nil
}

func getTransactionItem(gdb *gorm.DB, id string, roles []string) (*TransactionListItem, error) {
	_, curPtr, err := getLocaleConfig(gdb)
	if err != nil {
		return nil, err
	}

	var rows []transactionLedgerRow
	if err := gdb.Raw(`
		SELECT t.*, c.name AS category, a.name AS account_name,
			destination.name AS destination_account_name, `+paymentMethodSubquery+` AS payment_method_raw
		FROM transactions t
		JOIN categories c ON c.id = t.category_id
		LEFT JOIN accounts a ON a.id = t.account_id
		LEFT JOIN accounts destination ON destination.id = t.destination_account_id
		WHERE t.id = ?`, id).Scan(&rows).Error; err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, errors.New("Transaction not found.")
	}
	txRow := rows[0]

	if roles == nil {
		roles = []string{}
		if err := gdb.Table("transaction_sources ts").
			Joins("JOIN raw_emails re ON re.id = ts.email_id").
			Where("ts.transaction_id = ?", id).
			Order("re.internal_date_ms ASC").
			Pluck("ts.role", &roles).Error; err != nil {
			return nil, err
		}
	}
	tags := []TransactionTagItem{}
	if err := gdb.Raw(`
		SELECT tg.id, tg.name
		FROM transaction_tags tt
		JOIN tags tg ON tg.id = tt.tag_id
		WHERE tt.transaction_id = ?
		ORDER BY LOWER(tg.name) ASC, tg.id ASC`, id).Scan(&tags).Error; err != nil {
		return nil, err
	}
	isForeign := false
	if curPtr != nil && *curPtr != "" {
		isForeign = txRow.Currency != *curPtr
	}

	item := txRow.listItem(txRow.PaymentMethodRaw, tags, roles, isForeign)
	return &item, nil
}
