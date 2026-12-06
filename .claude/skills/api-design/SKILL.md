---
name: api-design
description: Pin down the exact v1 HTTP contract for the EDGAR Filings API — routes, DTOs, response shapes, status codes and error bodies.
when_to_use: In phase 2 to fix the contract, and whenever an endpoint, DTO, query parameter or response field is added or changed.
---

# API design

CLAUDE.md "API contract rules" is the source of truth, and backend.md sets the domain language (`Company`, `Filing`, `Paginated<T>`, with no synonyms). This skill turns them into checkable details; it never relaxes them.

## Steps
1. For each of the three endpoints, write: method and path, path and query parameters with types and bounds, the success body, and every error status.
2. Response shapes:
   - Company: `{ ticker, cik, name }`. `ticker` is upper case; `cik` is a string without padding; `name` is SEC's `name` as-is (e.g. `"Apple Inc."`).
   - Filing: `{ accessionNumber, formType, filingDate, reportDate, primaryDocumentUrl }`. Dates are `YYYY-MM-DD` or `null`, never `""`.
   - Single filing: the Filing fields plus `company: { ticker, cik, name }`.
   - List: `{ data: Filing[], pagination: { limit, offset, total } }`. `total` counts matches after filters and before pagination.
3. Query rules, following `ListFilingsQuery` in backend.md: `form` is one value, upper-cased and matched exactly, so `10-K` does not match `10-K/A`; `from` and `to` are strict ISO dates, inclusive on `reportDate`, and filings with `reportDate: null` are excluded when either is set; sorting stays newest first by `filingDate`; `limit` defaults to 20, range 1–100; `offset` defaults to 0, must be ≥ 0; `from > to` → 400.
4. Path parameters: `ticker` is matched case-insensitively against the fixed list (unknown → 404). `accessionNumber` is checked against `^\d{10}-\d{2}-\d{6}$` before any lookup; malformed and unknown both return 404 (decided).
5. Errors use Nest's standard body `{ statusCode, message, error }`. 502 always has a generic message such as "Upstream service unavailable".
6. Contract safety: no SEC field names (`form`, `primaryDocument`, `accessionNumber` arrays, `cik` padding) leak through. Within v1, changes may only add fields; never rename or remove.
7. Write a request and response example for each endpoint. Reuse them in README and in the e2e assertions.

## Output
The Contract section of docs/PLAN.md, with the table and examples.

## Next
Back to the orchestrator phase. In phase 3, `backend-testing` turns each row into e2e assertions.
