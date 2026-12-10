# Monthly dashboard summary

| Workload | Original median | Optimized median | Reduction |
| --- | ---: | ---: | ---: |
| June unfiltered summary | 28.72 ms | 18.70 ms | 10.02 ms (34.9%) |
| October unfiltered confirmation | 28.99 ms | 18.76 ms | 10.24 ms (35.3%) |

Final confirmation used three paired runs per version and workload. Both gains cleared the original 1.23 ms baseline spread. The fixture contains 50,000 synthetic transactions, and October uses different request inputs on that same fixture. The benchmark times the Go and SQLite summary path. The run had a minimum detectable gain and no fixed latency target.

## Query change

For unfiltered summaries, SQLite now aggregates expense and income from the five earlier months within the existing UTC bounds. The selected month still supplies individual rows for daily and group breakdowns and card payments. Filtered requests retain their existing query. If SQLite returns an integer overflow from the historical sum, the summary falls back to the original Go accumulation.

The original trace spent 25.67 ms loading 12,017 rows. Transferring fewer historical rows was expected to save more than the 1.43 ms selection threshold. The winning standalone comparison moved from 29.23 ms to 21.20 ms, which supports that estimate. A first experiment still returned individual historical rows. Its 1.20 ms gain fell inside baseline variation, and its category and tag cases slowed.

## Verification

All 11 full response comparisons passed across the benchmark and held-out requests. Five additional cases matched, covering daylight saving time, the implied current month, an empty month, a whitespace-only filter, and integer overflow. The Go internal suite and Fallow audit passed.

The selected-month and historical portions took 6.07 ms and 6.95 ms in separate query probes. Five separate historical range aggregates took 9.03 ms, and removing tag sorting saved 0.49 ms. The run stopped with 2 experiments, one kept and one inconclusive. The experiment loop and final confirmation took about 7.8 minutes. Local benchmark and judge cost was $0. Model usage cost was unavailable. The local ledger is at `.context/compound-engineering/ce-optimize/monthly-dashboard-summary/experiment-log.yaml`.
