# Tag-filtered transaction reads

On 2026-12-10, the median time to load the first 25 transactions filtered by `tag03` fell from **41.54 ms to 10.57 ms** on the 50,000-transaction SQLite fixture. The 30.97 ms reduction is **74.6%**. Final confirmation compared the original revision `e44fe6e` with `27e902f` and used three new runs per version in alternating order. The measured gain exceeded the 0.92 ms spread recorded across the three original baseline runs. The run used a minimum detectable gain and had no fixed latency target.

## Query change

The positive tag filter now uses the existing index on `transaction_tags(tag_id, transaction_id)` to build transaction membership from matching tag IDs. It preserves matching by normalized name or exact ID and returns each matching transaction once.

Before implementation, traces put the filtered count at 31.48 ms and suggested that removing its repeated tag lookups could recover up to about 31.5 ms from that stage. In the standalone experiment, the full request fell from 45.73 ms to 10.18 ms. The new trace put the filtered count at 0.75 ms, about 30.73 ms faster. The isolated count measurement supports the forecast. The standalone and final comparisons measure the entire read.

## Verification and limits

- The filter and query-plan checks passed in all benchmark runs. `go test ./internal/...`, `git diff --check`, and the Fallow audit also passed.
- All 15 complete response comparisons matched across ledger and dashboard calls, including pagination, missing tags, and combined filters.
- Selection and confirmation reused the same synthetic workload. The measured gain may depend on the tag distribution, especially for common tags and other page sizes.
- The page query now sorts matching rows. It took 2.16 ms in the new trace versus 1.29 ms before. That difference alone was smaller than baseline variability. The skipped-draft count was the largest remaining query at 5.90 ms and is shared across ledger loads.

The run stopped after one kept experiment because no further tag-filter change had a measurable expected gain on this workload. The experiment loop and final benchmark took about 3.3 minutes. Local benchmark and judge cost was $0. Model usage cost was unavailable. The local ledger is at `.context/compound-engineering/ce-optimize/tag-filtered-transactions/experiment-log.yaml`.
