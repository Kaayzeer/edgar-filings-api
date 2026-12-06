---
name: edgar-integration
description: Build or change the SEC EDGAR client, SEC response types and mapper in src/edgar/ — User-Agent, rate limit, timeouts, CIK padding, recent and paged filings, document URLs and fixtures.
when_to_use: Whenever code calls data.sec.gov or sec.gov, parses SEC JSON, builds a filing URL, or records test fixtures.
---

# EDGAR integration

Only `src/edgar/` may know SEC's data format. Everything it returns is domain types.

## Client (`edgar.client.ts`)
- Fetch with Node's built-in `fetch`. Send the `User-Agent` header from `SEC_USER_AGENT` on every request.
- Put a timeout on every request (`AbortSignal.timeout(ms)`, value from config).
- Rate limit: at most 10 requests per second across the whole process. One shared limiter, such as at least 100 ms between request starts. Never `Promise.all` over an unbounded list.
- A non-2xx status, a network error, a timeout or invalid JSON throws one internal error type. The service turns it into 502. The SEC body and URL go to the log only.
- Submissions URL: `https://data.sec.gov/submissions/CIK{cik padded to 10 digits}.json`. Additional pages: `https://data.sec.gov/submissions/{files[i].name}`.

## Types (`edgar.types.ts`)
Every type has the `Edgar` prefix (e.g. `EdgarSubmissions`, `EdgarFilingColumns`, `EdgarFileRef`). Type only the fields you read. Verified on 2026-12-06 against `CIK0000320193.json`: top-level `cik` is a padded string (`"0000320193"`), `name` (`"Apple Inc."`), `tickers` (`["AAPL"]`), and `filings: { recent, files }`; `files[]` entries look like `{ name: "CIK0000320193-submissions-001.json", filingCount, filingFrom, filingTo }`; `reportDate` contains `""`. `filings.recent` is columnar: parallel arrays such as `accessionNumber`, `filingDate`, `reportDate`, `form` and `primaryDocument`, where index i across the arrays is one filing. `filings.files[]` lists older pages; each page has the same columnar shape as `recent`. Treat every field as possibly missing or `""`.

## Mapper (`edgar.mapper.ts`)
- Columns → `Filing[]`; check that the arrays have the same length.
- `""` or missing → `null`; validate dates against `YYYY-MM-DD`.
- `primaryDocumentUrl = https://www.sec.gov/Archives/edgar/data/{unpadded cik}/{accession without dashes}/{primaryDocument}`, or `null` if there is no primary document.
- Rename fields to the contract names, e.g. `form` → `formType`.
- Map the top level to `Company` (`ticker` from config, `cik` unpadded, `name` from SEC).
- Pure exported functions (no class, no I/O), so they are easy to unit-test.

## Older filings
`recent` holds only about 1000 entries. Load every `files[]` page sequentially through the limiter, merge, and de-duplicate by accession number.

## Companies (`src/companies/companies.config.ts`)
Expected CIKs: AAPL 320193, META 1326801, GOOGL 1652044, AMZN 1018724, NFLX 1065280, GS 886982. Verify each against SEC's `company_tickers.json` once when the fixtures are recorded, and note the check in the WORKLOG.

## Fixtures
Store trimmed, real SEC JSON in `test/fixtures/` (e.g. `CIK0000320193.json` and one `files[]` page). Keep enough rows to test sorting, filters, `""` values and paging. Record each fixture once by hand with your own User-Agent; tests never fetch.

## Next
`store-and-cache` for how the results are cached and indexed; `backend-testing` for mapper unit tests.
