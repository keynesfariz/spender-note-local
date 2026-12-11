package domain

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"
	"testing"
	"time"

	"gorm.io/gorm"
)

// hotReadWorkloads returns the in-scope read paths exercised against the
// scaled fixture, as named closures over the real domain functions.
func hotReadWorkloads(gdb *gorm.DB) []struct {
	Name string
	Run  func() error
} {
	return []struct {
		Name string
		Run  func() error
	}{
		{"list_transactions_unfiltered", func() error {
			_, err := ListTransactions(gdb, ListTransactionsParams{Page: 1, PageSize: 25})
			return err
		}},
		{"list_transactions_category", func() error {
			_, err := ListTransactions(gdb, ListTransactionsParams{Category: "Food", Page: 1, PageSize: 25})
			return err
		}},
		{"list_transactions_tag", func() error {
			_, err := ListTransactions(gdb, ListTransactionsParams{Tag: "tag03", Page: 1, PageSize: 25})
			return err
		}},
		{"list_transactions_untagged", func() error {
			_, err := ListTransactions(gdb, ListTransactionsParams{UntaggedOnly: true, Page: 1, PageSize: 25})
			return err
		}},
		{"list_transactions_remark_search", func() error {
			_, err := ListTransactions(gdb, ListTransactionsParams{Search: "coffee", Page: 1, PageSize: 25})
			return err
		}},
		{"list_transactions_month_range", func() error {
			_, err := ListTransactions(gdb, ListTransactionsParams{Month: "2025-06", Page: 1, PageSize: 25})
			return err
		}},
		{"monthly_spending_summary", func() error {
			_, err := GetMonthlySpendingSummary(gdb, "2025-06")
			return err
		}},
		{"list_accounts_balances", func() error {
			_, err := ListAccounts(gdb)
			return err
		}},
		{"assistant_query_transactions", func() error {
			_, _, err := ExecuteAssistantTool(gdb, "query_transactions", `{"period":"this_month"}`)
			return err
		}},
		{"assistant_compare_periods", func() error {
			_, _, err := ExecuteAssistantTool(gdb, "compare_periods", `{"fromA":"2025-05-01","toA":"2025-05-31","fromB":"2025-06-01","toB":"2025-06-30"}`)
			return err
		}},
		{"assistant_category_tag_usage", func() error {
			_, _, err := ExecuteAssistantTool(gdb, "category_and_tag_usage", `{"from":"2025-06-01","to":"2025-06-30"}`)
			return err
		}},
		{"assistant_spending_drivers", func() error {
			_, _, err := ExecuteAssistantTool(gdb, "spending_drivers", `{"from":"2025-06-01","to":"2025-06-30"}`)
			return err
		}},
		{"triage_skipped_listing", func() error {
			_, err := ListSkippedTransactions(gdb, 1, 100)
			return err
		}},
		{"triage_ignored_listing", func() error {
			_, err := ListIgnoredEmails(gdb, ListIgnoredEmailsParams{Page: 1, PageSize: 25})
			return err
		}},
	}
}

type sqlBenchReport struct {
	TotalMs         float64            `json:"total_ms"`
	P95Ms           float64            `json:"p95_ms"`
	Queries         map[string]float64 `json:"queries"`
	UnexpectedScans int                `json:"unexpected_scans"`
}

// TestSQLBenchmarkJSON runs warm iterations of every hot read path against
// the scaled fixture and prints one JSON line. Gated behind
// CASHNOTE_SQL_BENCH_JSON=1 so a normal test run stays fast.
func TestSQLBenchmarkJSON(t *testing.T) {
	if os.Getenv("CASHNOTE_SQL_BENCH_JSON") != "1" {
		t.Skip("set CASHNOTE_SQL_BENCH_JSON=1 to run the scaled SQL benchmark")
	}
	gdb := scaledTestDB(t)
	workloads := hotReadWorkloads(gdb)

	// Warm-up pass (also surfaces errors before timing).
	for _, w := range workloads {
		if err := w.Run(); err != nil {
			t.Fatalf("warm-up %s: %v", w.Name, err)
		}
	}

	const iterations = 3
	perQuery := map[string]float64{}
	var samples []float64
	var total float64
	for _, w := range workloads {
		best := time.Duration(1<<62 - 1)
		for i := 0; i < iterations; i++ {
			start := time.Now()
			if err := w.Run(); err != nil {
				t.Fatalf("benchmark %s: %v", w.Name, err)
			}
			d := time.Since(start)
			if d < best {
				best = d
			}
		}
		ms := float64(best) / float64(time.Millisecond)
		perQuery[w.Name] = ms
		samples = append(samples, ms)
		total += ms
	}
	sort.Float64s(samples)
	p95 := samples[int(float64(len(samples))*0.95)]
	if p95 == 0 && len(samples) > 0 {
		p95 = samples[len(samples)-1]
	}

	report := sqlBenchReport{
		TotalMs:         total,
		P95Ms:           p95,
		Queries:         perQuery,
		UnexpectedScans: countUnexpectedScans(t, gdb),
	}
	if report.UnexpectedScans > 0 {
		t.Fatalf("benchmark guard: %d unexpected scans (see TestSQLExplainQueryPlans)", report.UnexpectedScans)
	}
	out, err := json.Marshal(report)
	if err != nil {
		t.Fatal(err)
	}
	fmt.Println(string(out))
}

func BenchmarkSQLHotPaths(b *testing.B) {
	if testing.Short() {
		b.Skip("short mode")
	}
	gdb := scaledTestDB(b)
	workloads := hotReadWorkloads(gdb)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		for _, w := range workloads {
			if err := w.Run(); err != nil {
				b.Fatalf("%s: %v", w.Name, err)
			}
		}
	}
}
