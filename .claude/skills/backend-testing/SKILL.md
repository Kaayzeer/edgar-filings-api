---
name: backend-testing
description: Write the red Jest unit tests and supertest e2e tests for each EDGAR API slice, using SEC fixtures and never the network, then verify they go green.
when_to_use: Used by Lead at the start of every phase 3 slice (red tests before delegating), when verifying a LEVERANS, or when a test fails.
---

# Backend testing

Test-first: Lead writes the tests, confirms they fail for the right reason, and only then delegates to `senior-backend-engineer`. Every mandatory acceptance-matrix row gets at least one test. Tests never hit the network and pass from a clean checkout (`npm ci && npm test && npm run test:e2e`).

## Red test rules
- Write tests against the contract names and the backend.md file names (`FilingsService`, `FilingsStore`, `EdgarClient`, `ListFilingsQuery`, the mapper functions). A missing implementation should fail the test. If it would only fail to compile, add a minimal empty stub (a class or function that throws `Error('not implemented')`) so the failure is a real assertion.
- Name the acceptance-matrix IDs in the `describe` or `it` text.

## Unit tests (`<file>.spec.ts` next to the source)
- Mapper: columns → `Filing[]`, `""` → `null` (especially `reportDate`), URL with unpadded CIK and the accession without dashes, mismatched array lengths, merging `files[]` pages without duplicates.
- Service, with a fake store: newest first by `filingDate`; `form` exact match after upper-casing (`10-k` matches `10-K`, not `10-K/A`); `from`/`to` inclusive on `reportDate`, with `reportDate: null` excluded; default `limit` 20, maximum 100; `from > to` → 400; `total` counted before pagination; `limit`/`offset` windows; unknown ticker → 404.
- Store: the list in `store-and-cache`.
- Client, with a stubbed global `fetch`: User-Agent header, padded CIK in the URL, timeout signal, non-2xx → internal error, requests spaced by the limiter.

## E2E tests (`test/*.e2e-spec.ts`)
- `Test.createTestingModule({ imports: [AppModule] }).overrideProvider(EdgarClient).useValue(fakeEdgarClient(fixtures))`, then `configureApp(app)`, the same setup as `main.ts`.
- Per endpoint: 200 with the full response shape; lower-case ticker; 404 for an unknown ticker, an unknown accession and a malformed accession; the single-filing body includes `company: { ticker, cik, name }`; 400 for an invalid date, `from > to`, `limit` 0 or 101, negative `offset`, or an unknown query parameter; 502 when the fake client rejects, with a body free of SEC URLs, SEC text and stack traces.
- Assert on the examples in the Contract section of docs/PLAN.md. Write tests only for slices that are in the approved plan.

## Running
Run the targeted file first (`npx jest path/to/file` or `npm run test:e2e -- -t "<name>"`), then the full suites, with `npm run test:cov` for the coverage the LEVERANS reports. Report exact commands and counts. Never use `.only` or `.skip`, and never weaken a test.

## Next
Red → delegate to `senior-backend-engineer`. Green and verified → `change-review`.
