# SEC fixtures

Real SEC EDGAR submissions JSON, recorded on 2026-12-06 and trimmed for tests. Tests never call SEC.

| File | Source | Trimmed to |
|---|---|---|
| `CIK0000320193.json` | `https://data.sec.gov/submissions/CIK0000320193.json` (Apple) | Top-level `cik`, `entityType`, `name`, `tickers`, `exchanges`; 15 rows of `filings.recent` (newest rows, the four latest 10-Ks, three 8-Ks, rows with an empty `reportDate`); `filings.files` unchanged (one page) |
| `CIK0000320193-submissions-001.json` | `https://data.sec.gov/submissions/CIK0000320193-submissions-001.json` | 10 rows, including `10-K`, `10-K/A`, `10-K405`, empty `primaryDocument` and empty `reportDate`, and a paper filing whose accession prefix (`9999999997`) is not Apple's CIK |
| `CIK0001065280.json` | `https://data.sec.gov/submissions/CIK0001065280.json` (Netflix) | 10 rows of `filings.recent` (six filings on the same day, two 8-Ks, two 10-Ks); `filings.files` emptied (the real file lists three older pages) |

All 16 columns of each row are kept, so the fixtures have SEC's real shape. Rows keep SEC's order (newest first). `filingCount` in `files[]` still shows the real, untrimmed count.

To re-record: fetch each source URL with a `User-Agent` header from `SEC_USER_AGENT` (at most 10 requests per second), then trim it the same way.
