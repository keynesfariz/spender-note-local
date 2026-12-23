package domain

import (
	"regexp"
	"strings"
	"testing"

	"gorm.io/gorm"
)

// A query-plan check over the representative hot read paths. Each case names
// the tables it may legitimately touch; a plain SCAN (without USING INDEX)
// of a large table fails unless the case documents why that scan is
// unavoidable.
//
// Known unavoidable scans:
//   - remark_search: substring LOWER(remark) LIKE '%...%' cannot use a
//     B-tree index, and full-text virtual tables are out of scope.
var scanRe = regexp.MustCompile(`\bSCAN\s+(?:transactions|t|raw_emails|re|email_extractions|ee|transaction_sources|transaction_tags|tt|ts|account_reconciliations|senders|tags|accounts|categories)\b`)

func isUnindexedScan(detail string) bool {
	if strings.Contains(detail, "USING INDEX") || strings.Contains(detail, "USING COVERING INDEX") {
		return false
	}
	return scanRe.MatchString(detail)
}

type explainCase struct {
	name           string
	query          string
	args           []any
	allowScan      bool // documented unavoidable scan (see header comment)
	allowTempBTree bool
}

func explainCases() []explainCase {
	monthStart, monthEnd := "2025-06-01T00:00:00Z", "2025-07-01T00:00:00Z"
	return []explainCase{
		{
			name: "transaction_page_unfiltered",
			query: `
				SELECT t.*, c.name AS category, a.name AS account_name, destination.name AS destination_account_name
				FROM transactions t
				CROSS JOIN categories c ON c.id = t.category_id
				LEFT JOIN accounts a ON a.id = t.account_id
				LEFT JOIN accounts destination ON destination.id = t.destination_account_id
				ORDER BY t.occurred_at_utc DESC, t.created_at_utc DESC, t.id DESC
				LIMIT ? OFFSET ?`,
			args: []any{25, 0},
		},
		{
			name: "transaction_page_oldest",
			query: `
				SELECT t.*, c.name AS category, a.name AS account_name, destination.name AS destination_account_name
				FROM transactions t
				CROSS JOIN categories c ON c.id = t.category_id
				LEFT JOIN accounts a ON a.id = t.account_id
				LEFT JOIN accounts destination ON destination.id = t.destination_account_id
				ORDER BY t.occurred_at_utc ASC, t.created_at_utc ASC, t.id ASC
				LIMIT ? OFFSET ?`,
			args: []any{25, 0},
		},
		{
			name: "transaction_page_category",
			query: `
				SELECT t.*, c.name AS category, a.name AS account_name, destination.name AS destination_account_name
				FROM transactions t
				CROSS JOIN categories c ON c.id = t.category_id
				LEFT JOIN accounts a ON a.id = t.account_id
				LEFT JOIN accounts destination ON destination.id = t.destination_account_id
				WHERE t.category_id = (SELECT id FROM categories WHERE name = ?)
				ORDER BY t.occurred_at_utc DESC, t.created_at_utc DESC, t.id DESC
				LIMIT ? OFFSET ?`,
			args: []any{"Food", 25, 0},
		},
		{
			name: "transaction_page_untagged",
			query: `
				SELECT t.*, c.name AS category, a.name AS account_name, destination.name AS destination_account_name
				FROM transactions t
				CROSS JOIN categories c ON c.id = t.category_id
				LEFT JOIN accounts a ON a.id = t.account_id
				LEFT JOIN accounts destination ON destination.id = t.destination_account_id
				WHERE NOT EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.transaction_id = t.id)
				ORDER BY t.occurred_at_utc DESC, t.created_at_utc DESC, t.id DESC
				LIMIT ? OFFSET ?`,
			args: []any{25, 0},
		},
		{
			name:      "transaction_page_remark_search",
			allowScan: true, // substring search; see header comment
			query: `
				SELECT t.*, c.name AS category, a.name AS account_name, destination.name AS destination_account_name
				FROM transactions t
				CROSS JOIN categories c ON c.id = t.category_id
				LEFT JOIN accounts a ON a.id = t.account_id
				LEFT JOIN accounts destination ON destination.id = t.destination_account_id
				WHERE (LOWER(t.remark) LIKE ? OR LOWER(COALESCE(t.note, '')) LIKE ?)
				ORDER BY t.occurred_at_utc DESC, t.created_at_utc DESC, t.id DESC
				LIMIT ? OFFSET ?`,
			args: []any{"%coffee%", "%coffee%", 25, 0},
		},
		{
			name: "monthly_summary_rows",
			query: `
				SELECT t.id, t.kind, t.amount_minor, t.currency, c.name AS category, t.account_id, a.name AS account_name, t.occurred_at_utc
				FROM transactions t
				CROSS JOIN categories c ON c.id = t.category_id
				LEFT JOIN accounts a ON a.id = t.account_id
				LEFT JOIN accounts destination ON destination.id = t.destination_account_id
				WHERE t.occurred_at_utc >= ? AND t.occurred_at_utc < ?
				  AND ((t.kind IN ('expense', 'income')) OR (t.kind = 'transfer' AND destination.type = 'credit_card' AND t.occurred_at_utc >= ?))`,
			args: []any{"2025-01-01T00:00:00Z", monthEnd, monthStart},
		},
		{
			name:           "account_latest_reconciliation",
			allowTempBTree: true, // rowid tie-break sorts only the per-account rows already narrowed by the index
			query: `
				SELECT id, account_id, currency, computed_balance_minor, actual_balance_minor, adjustment_minor, note, recorded_at_utc
				FROM account_reconciliations
				WHERE account_id = ? AND recorded_at_utc <= ?
				ORDER BY recorded_at_utc DESC, rowid DESC
				LIMIT 1`,
			args: []any{"acct-0", "2026-01-01T00:00:00Z"},
		},
		{
			name:  "account_movements_aggregate",
			query: movementAggregateQuery(),
			args:  movementAggregateArgs("acct-0", "IDR", "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z", anchorAtOrAfterInitialBalance, "2024-01-01T00:00:00Z", 1, "2025-06-01T00:00:00Z", "2025-07-01T00:00:00Z", "2025-05-01T00:00:00Z", "2025-06-01T00:00:00Z"),
		},
		{
			name:  "assistant_account_movements",
			query: `SELECT account_id, currency, kind, signed_outflow_minor, posted_at_utc FROM (` + accountMovementsSQL + `) WHERE account_id IN ('acct-0','acct-1','acct-2','acct-3','acct-4','acct-5','acct-6','acct-7')`,
		},
		{
			name: "assistant_tag_usage_counts",
			query: `
				SELECT tg.id, tg.name, COUNT(x.id) AS transaction_count
				FROM tags tg
				LEFT JOIN (SELECT tt.tag_id AS tag_id, t.id AS id FROM transactions t
					JOIN transaction_tags tt ON tt.transaction_id=t.id
					WHERE 1=1 AND t.occurred_at_utc >= ? AND t.occurred_at_utc < ?) x ON x.tag_id=tg.id
				GROUP BY tg.id`,
			args: []any{monthStart, monthEnd},
		},
		{
			name: "assistant_tag_usage_totals",
			query: `
				SELECT tg.id, x.currency, SUM(x.amount_minor) AS total_minor
				FROM tags tg
				JOIN (SELECT tt.tag_id AS tag_id, t.currency AS currency, t.amount_minor AS amount_minor FROM transactions t
					JOIN transaction_tags tt ON tt.transaction_id=t.id
					WHERE t.kind='expense' AND t.occurred_at_utc >= ? AND t.occurred_at_utc < ?) x ON x.tag_id=tg.id
				GROUP BY tg.id, x.currency`,
			args: []any{monthStart, monthEnd},
		},
		{
			name: "assistant_compare_periods",
			query: `
				SELECT t.currency, t.kind, COALESCE(c.name, 'Uncategorized') AS category, 'A' AS period, SUM(t.amount_minor) AS total_minor
				FROM transactions t LEFT JOIN categories c ON c.id=t.category_id
				WHERE t.kind IN ('expense','income') AND t.occurred_at_utc>=? AND t.occurred_at_utc<?
				GROUP BY t.currency, t.kind, category`,
			args: []any{monthStart, monthEnd},
		},
		{
			name:           "assistant_spending_drivers_grouped",
			allowTempBTree: true, // ordering by aggregate totals cannot be index-ordered
			query: `
				SELECT MIN(remark) AS remark, currency, SUM(amount_minor) AS total_minor, COUNT(*) AS count, CAST(AVG(amount_minor) AS INTEGER) AS average_minor
				FROM transactions
				WHERE kind='expense' AND occurred_at_utc >= ? AND occurred_at_utc < ?
				GROUP BY LOWER(TRIM(remark)), currency
				HAVING COUNT(*) >= 2
				ORDER BY currency, total_minor DESC, LOWER(MIN(remark)) ASC`,
			args: []any{monthStart, monthEnd},
		},
		{
			name:           "triage_skipped_page",
			allowTempBTree: true, // ordering is COALESCE(ee.occurred, re.received) across the join
			query: `
				SELECT re.id AS email_id, re.sender_id, re.from_address, re.subject, ee.amount_minor
				` + eligibleSkippedDraftBase + `
				ORDER BY COALESCE(ee.occurred_at_utc, re.received_at_utc) DESC, re.internal_date_ms DESC, re.id DESC LIMIT ? OFFSET ?`,
			args: []any{100, 0},
		},
		{
			name:           "triage_skipped_count",
			allowTempBTree: true,
			query:          `SELECT COUNT(*) ` + eligibleSkippedDraftBase,
		},
		{
			name: "triage_ignored_senders",
			query: `
				SELECT DISTINCT spender_normalized_sender(from_address) AS email
				FROM (SELECT DISTINCT re.from_address` + ignoredEmailBase + `)
				ORDER BY email`,
		},
		{
			name:           "triage_ignored_page",
			allowTempBTree: true, // ordering is COALESCE(ee.occurred, re.received) across the join
			query: `
				SELECT re.id AS email_id, re.from_address, re.subject, re.received_at_utc, ee.amount_minor
				` + ignoredEmailBase + `
				ORDER BY COALESCE(ee.occurred_at_utc, re.received_at_utc) DESC, re.internal_date_ms DESC, re.id DESC
				LIMIT ? OFFSET ?`,
			args: []any{25,
				0},
		},
	}
}

func explainQueryPlan(t *testing.T, gdb *gorm.DB, c explainCase) []string {
	t.Helper()
	var rows []struct {
		ID      int    `gorm:"column:id"`
		Parent  int    `gorm:"column:parent"`
		NotUsed int    `gorm:"column:notused"`
		Detail  string `gorm:"column:detail"`
	}
	if err := gdb.Raw("EXPLAIN QUERY PLAN "+c.query, c.args...).Scan(&rows).Error; err != nil {
		t.Fatalf("explain %s: %v", c.name, err)
	}
	details := make([]string, 0, len(rows))
	for _, r := range rows {
		details = append(details, r.Detail)
	}
	return details
}

func unexpectedScanDetails(c explainCase, details []string) []string {
	if c.allowScan {
		return nil
	}
	var bad []string
	for _, d := range details {
		if isUnindexedScan(d) {
			bad = append(bad, d)
		}
		if !c.allowTempBTree && (strings.Contains(d, "USE TEMP B-TREE FOR ORDER BY") || strings.Contains(d, "USE TEMP B-TREE FOR RIGHT PART OF ORDER BY")) {
			bad = append(bad, d)
		}
	}
	return bad
}

func countUnexpectedScans(t *testing.T, gdb *gorm.DB) int {
	t.Helper()
	total := 0
	for _, c := range explainCases() {
		details := explainQueryPlan(t, gdb, c)
		for _, d := range details {
			if !c.allowScan && isUnindexedScan(d) {
				total++
			}
		}
	}
	return total
}

func TestSQLExplainQueryPlans(t *testing.T) {
	gdb := scaledTestDB(t)
	for _, c := range explainCases() {
		t.Run(c.name, func(t *testing.T) {
			details := explainQueryPlan(t, gdb, c)
			for _, d := range details {
				t.Logf("plan: %s", d)
			}
			if bad := unexpectedScanDetails(c, details); len(bad) > 0 {
				t.Errorf("unexpected scan/sort in %s:\n%s", c.name, strings.Join(bad, "\n"))
			}
		})
	}
}
