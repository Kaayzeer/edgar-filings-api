---
name: store-and-cache
description: Build FilingsStore for the EDGAR API — per-ticker TTL cache of the in-flight promise, no caching of failures, and the accession-number index (Map<string, Filing>), per the backend.md store template.
when_to_use: When writing or changing filings.store.ts, cache behavior, or lookup of a filing by accession number. Replaces database design; this project has no database.
---

# Store and cache

`FilingsStore` is the only persistence boundary: an injectable class that can be swapped later. Do not add a database, ORM or cache library. Start from the store template in .claude/agents/backend.md.

## Behavior
One submissions load gives both the company and its filings, so the cached promise holds `{ company: Company; filings: Filing[] }`, extending the backend.md template. `getForCompany` resolves to the filings, and `getCompany` resolves to the company from the same cache entry; no extra upstream call.
- `getForCompany(company: Company): Promise<Filing[]>`
  - The cache holds `{ loadedAt, data: Promise<{ company; filings }> }` per ticker. Caching the promise de-duplicates concurrent calls.
  - Within the TTL → return the cached promise. TTL comes from config.
  - On failure → `cache.delete(ticker)` in `.catch`, then rethrow. Failures are never cached.
  - `load` returns the filings sorted newest first (`filingDate` descending, `accessionNumber` as the tie-break), and fills `byAccession`.
- `byAccession: Map<string, Filing>`, filled on every successful load.
- `findByAccession(accessionNumber): Promise<Filing | undefined>`:
  1. Index hit → return the filing.
  2. Miss → call `getForCompany` for the companies in `companies.config.ts` that are not loaded yet, **sequentially** (the client's limiter caps the request rate), and check the index after each one.
  3. Still missing → `undefined`; the service turns it into `NotFoundException`.
  Never derive the company from the accession prefix, which identifies the filer agent, not the company.
- Reading the clock through `Date.now()` is fine; tests use `jest.useFakeTimers()` and `jest.setSystemTime()`.

## Tests Lead writes red first
Two concurrent calls → one client call. TTL expiry → reload. Rejected load → nothing cached, and the next call retries. Accession lookup before and after the company is loaded. Unknown accession → `undefined`. Sort order.
