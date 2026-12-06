# Plan: Filings API on SEC EDGAR

Status: **APPROVED 2026-12-06 (Gate A + Gate B)**; PC1 approved. Current slice: S11 (PC2)
Owner: Lead (orchestrator). Production code: senior-backend-engineer.
Sources: `docs/ASSIGNMENT.md` (original), `CLAUDE.md` (refinements and decisions of 2026-12-06), `.claude/agents/backend.md` (naming and templates).

---

## 1. Scope

### In
- `GET /v1/companies/:ticker`: look up a company by ticker.
- `GET /v1/companies/:ticker/filings`: list filings newest first, filtered by one form type and a date range, with offset pagination.
- `GET /v1/filings/:accessionNumber`: one filing, including its company.
- The six companies AAPL, META, GOOGL, AMZN, NFLX and GS; data read from SEC submissions JSON and held in memory.
- Run instructions (README), a short note (NOTES.md), and tests that run offline from a clean checkout.

### Out
- Database, persistence, auth, Docker, frontend, OpenAPI/Swagger, cursor pagination, more than one form type per request, more companies, retries with backoff, metrics. Candidates go to NOTES.md "Next".

### Assumptions
| # | Assumption | Reason |
|---|---|---|
| AS1 | The six tickers are fixed in config; any other ticker returns 404, even if SEC knows it. | The assignment names exactly six companies. |
| AS2 | `offset` ≥ `total` returns 200 with `data: []`. | This is standard behavior for offset pagination; it is not an error. |
| AS3 | Nest's default error body `{ statusCode, message, error }` is the error contract. | It is stable and conventional, and needs no extra code. |
| AS4 | Filings without a primary document get `primaryDocumentUrl: null`. | Missing values are `null`, never `""`. |
| AS5 | All `filings.files[]` pages are loaded on the first request for a ticker. | It is simple and gives a correct `total`; lazy loading goes to "Next". |

---

## 2. Acceptance matrix

| ID | Requirement | Where | How it is tested |
|---|---|---|---|
| A1 | Company by ticker returns `{ ticker, cik, name }`; `name` from SEC, `cik` unpadded | service, store, mapper | e2e: `GET /v1/companies/AAPL` |
| A2 | Ticker is case-insensitive | service | e2e: `GET /v1/companies/aapl` |
| A3 | Unknown ticker → 404 on both company endpoints | service | e2e: `/companies/XXXX` and `/companies/XXXX/filings` |
| A4 | Filings sorted newest first by `filingDate`, tie-break `accessionNumber` | store | unit (store); e2e order check |
| A5 | `form`: one value, upper-cased, exact match (`10-K` ≠ `10-K/A`) | DTO, service | unit (service); e2e `?form=10-k` |
| A6 | `from`/`to` inclusive on `reportDate`; `reportDate: null` excluded when either is set | service | unit (service) |
| A7 | Invalid ISO date or `from > to` → 400 | DTO, service | e2e |
| A8 | Envelope `{ data, pagination: { limit, offset, total } }`; `limit` defaults to 20, range 1–100; `offset` defaults to 0, ≥ 0; `total` counted before paging | DTO, service | unit (service); e2e `limit=0`, `limit=101`, `offset=-1` |
| A9 | Unknown query parameter → 400 | ValidationPipe | e2e `?foo=1` |
| A10 | Filing has `formType`, `filingDate`, `reportDate`, `accessionNumber`, `primaryDocumentUrl`; ISO dates; `""` → `null` | mapper | unit (mapper); e2e exact key set |
| A11 | Older filings from `filings.files[]` are merged and de-duplicated | client, mapper | unit (mapper merge); unit (client fetches pages) |
| A12 | Single filing by accession number includes `company: { ticker, cik, name }` | service, store | e2e |
| A13 | Malformed or unknown accession → 404; lookup works before the company is cached; never derived from the accession prefix | store, service | unit (store); e2e |
| A14 | Upstream error or timeout → 502 with a generic message; no SEC URL, body or stack in the response | client, service | unit (client); e2e with a rejecting fake |
| A15 | User-Agent from `SEC_USER_AGENT` on every request; padded CIK in data.sec.gov URLs; timeout on every request; at most 10 req/s | client | unit (client, stubbed `fetch`) |
| A16 | TTL cache per ticker; in-flight promise de-duplicated; failures never cached | store | unit (store, fake timers) |
| A17 | No SEC field names or structures in any response | mapper, e2e | e2e exact key assertions |
| A18 | Config through ConfigService; app fails to start without `SEC_USER_AGENT` | config | unit (config validation) |
| A19 | README (setup, curl, tests) and NOTES.md (built / skipped / next) | docs | quality gate, manual check |
| A20 | Runs and passes from a clean checkout; Node pinned | repo | quality gate: clone → `npm ci` → build → test → test:e2e |
| A21 | TypeScript strict and NestJS; in-memory only | repo | quality gate: tsc, review |

---

## 3. Design

### Layers and files
```
src/
  main.ts                    bootstrap: configureApp(app), listen(PORT)
  app.setup.ts               configureApp(): prefix 'v1' + global ValidationPipe (shared with e2e)
  app.module.ts              ConfigModule (validated env), FilingsModule
  companies/
    companies.config.ts      COMPANIES: ticker → cik (6 entries)
  edgar/                     ← the only code that knows SEC's format
    edgar.types.ts           EdgarSubmissions, EdgarFilingColumns, EdgarFileRef
    edgar.client.ts          EdgarClient: fetch + User-Agent + timeout + limiter; throws EdgarUpstreamError
    edgar.mapper.ts          toCompany(), toFilings(), mergeFilings(), primaryDocumentUrl()
  filings/
    domain/filing.ts         Company, Filing, FilingWithCompany, Paginated<T>
    dto/list-filings.query.ts ListFilingsQuery
    filings.store.ts         FilingsStore: TTL cache of { company, filings }, in-flight dedupe, byAccession index
    filings.service.ts       FilingsService: ticker resolution, filters, paging, 404/400/502 mapping
    filings.controller.ts    the three routes, no logic
    filings.module.ts
test/
  fixtures/                  trimmed, real SEC JSON
  fake-edgar-client.ts       EdgarClient replacement backed by the fixtures
  app.e2e-spec.ts
```
Dependency direction: controller → service → store → EdgarClient → mapper → domain. Nothing outside `src/edgar/` imports `edgar.types.ts`.

### Data flow
1. **Company:** `service.getCompany(ticker)` upper-cases the ticker and looks it up in `COMPANIES` (miss → 404). Then `store.getCompany(ref)` loads or reuses the cached submissions and returns `Company`.
2. **Filing list:** the service validates `from <= to` (else 400), gets `store.getForCompany(ref)` (already sorted), filters on `form` and `reportDate`, slices by `offset`/`limit`, and builds the envelope.
3. **Single filing:** the service checks the accession pattern `^\d{10}-\d{2}-\d{6}$` (a miss → 404, no upstream call). Then `store.findByAccession()`: on an index hit it returns the filing; on a miss it loads the uncached companies one at a time, checking the index after each, and if still missing → 404. The result is the filing plus its company.
4. **Load (store → client):** fetch `CIK{padded}.json`, then each `files[].name` page sequentially through the limiter. The mapper turns the data into `Company` and `Filing[]` and merges them; the store sorts, indexes and caches.

### Failure behavior
| Situation | Result |
|---|---|
| Unknown ticker | 404 `Company not found` |
| Malformed or unknown accession | 404 `Filing not found` |
| Invalid query, unknown parameter, `from > to` | 400 (ValidationPipe message, or `from must be before to`) |
| SEC non-2xx, network error, timeout, invalid JSON | `EdgarUpstreamError` → service throws 502 `Upstream service unavailable`; details logged server-side only; nothing cached |
| Missing `SEC_USER_AGENT` at startup | the app refuses to start, with a clear config error |

---

## 4. API contract (v1)

### `GET /v1/companies/:ticker`
```
GET /v1/companies/aapl
200
{ "ticker": "AAPL", "cik": "320193", "name": "Apple Inc." }
```

### `GET /v1/companies/:ticker/filings`
| Param | Type | Rules |
|---|---|---|
| `form` | string | optional; one value; upper-cased; exact match |
| `from`, `to` | `YYYY-MM-DD` | optional; strict ISO; inclusive on `reportDate`; `from <= to` |
| `limit` | int | optional; default 20; 1–100 |
| `offset` | int | optional; default 0; ≥ 0 |

```
GET /v1/companies/AAPL/filings?form=10-k&from=2023-01-01&limit=2
200
{
  "data": [
    {
      "accessionNumber": "0000320193-25-000079",
      "formType": "10-K",
      "filingDate": "2025-10-31",
      "reportDate": "2025-09-27",
      "primaryDocumentUrl": "https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm"
    },
    { "...": "next 10-K" }
  ],
  "pagination": { "limit": 2, "offset": 0, "total": 3 }
}
```

### `GET /v1/filings/:accessionNumber`
```
GET /v1/filings/0000320193-25-000079
200
{
  "accessionNumber": "0000320193-25-000079",
  "formType": "10-K",
  "filingDate": "2025-10-31",
  "reportDate": "2025-09-27",
  "primaryDocumentUrl": "https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm",
  "company": { "ticker": "AAPL", "cik": "320193", "name": "Apple Inc." }
}
```
The values in the examples are illustrative; slice S1 replaces them with values from the recorded fixtures.

### Errors
```
404 { "statusCode": 404, "message": "Company not found", "error": "Not Found" }
400 { "statusCode": 400, "message": ["limit must not be greater than 100"], "error": "Bad Request" }
502 { "statusCode": 502, "message": "Upstream service unavailable", "error": "Bad Gateway" }
```

---

## 5. Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | `form` takes one value with an exact match after upper-casing | Decided by the user; predictable, no hidden amendment matching |
| D2 | The date range filters on `reportDate`; `null` is excluded when filtering; the sort stays on `filingDate` | Decided by the user; sorting by `filingDate` keeps "newest first" well defined, since `reportDate` can be null |
| D3 | `name` comes from SEC; the config holds ticker → CIK only | Decided by the user; one source of truth, no stale names |
| D4 | Malformed accession → 404, checked before any lookup | Decided by the user; one simple answer ("no such filing") and no upstream call for junk input |
| D5 | The single filing includes `company` | Decided by the user; the client should not have to resolve the company itself |
| D6 | `limit` defaults to 20, capped at 100 | Industry practice; raising either later is additive, lowering would break clients |
| D7 | One cache entry per ticker holds `{ company, filings }` | One SEC load serves all three endpoints |
| D8 | Cache TTL 10 minutes (`CACHE_TTL_MS=600000`) | Filings change a few times a day; this is fresh enough and spares SEC |
| D9 | Timeout of 10 s per SEC request (`SEC_TIMEOUT_MS=10000`) | Fails fast with 502 instead of hanging clients |
| D10 | Rate limit: one shared limiter, at least 125 ms between request starts (`SEC_MIN_INTERVAL_MS=125`, ≈ 8 req/s) | Stays safely under SEC's 10 req/s, with no dependency |
| D11 | Older pages are loaded eagerly and sequentially on the first load of a ticker | Gives a correct `total` and complete history; slow only once per TTL window |
| D12 | An accession miss loads uncached companies one at a time | Bounded (at most 6 companies); never derived from the prefix |
| D13 | Upstream errors are mapped to 502 in the service, not by a global filter | Explicit, easy to test, and nothing global to reason about |
| D14 | All three routes live in `filings.controller.ts` | The file structure in CLAUDE.md has no companies controller; one small feature module |
| D15 | `src/app.setup.ts` exports `configureApp()` | e2e tests must use the same prefix and ValidationPipe as `main.ts`; importing `main.ts` would start the server. This file is not in the CLAUDE.md layout (an additive deviation). |
| D16 | Environment is validated at startup through `ConfigModule.forRoot({ validate })` with a small hand-written check | No extra dependency such as Joi |
| D17 | Node 26 (active LTS), pinned in `.nvmrc` and `engines: >=26 <27` | Required by CLAUDE.md; PC1 |
| D18 | Scaffolded with `nest new --type cjs`: CommonJS and Jest | Nest 12 defaults to ESM with Vitest; CLAUDE.md requires Jest |
| D19 | Removed `@nestjs/observe` (external telemetry service), `@nestjs/mau` and the `deploy` script from the scaffold; did not copy the generated AGENTS.md, CLAUDE.md, README or sample controller | Outside the scope; no external services |
| D20 | Lint is the scaffold's oxlint, with `no-explicit-any` raised to error | Nest 12 default; CLAUDE.md forbids `any` |
| D21 | Env validated in `src/config/env.validation.ts` with class-validator; `SEC_MIN_INTERVAL_MS` < 100 is refused | Reuses a dependency we already have; the config cannot break SEC's 10 req/s |
| D22 | The config type is `CompanyRef { ticker, cik }`, with `findCompanyRef()` for case-insensitive lookup | Keeps `Company` (with `name`) as the domain and public type |
| D23 | `EdgarClient.loadCompany(ref)` fetches the submissions and all older pages and returns `{ company, filings }` as domain types (it uses the mapper) | Only src/edgar/ may know SEC's format, so the store never sees SEC types |
| D24 | The client checks the shape of SEC JSON at runtime, and older page names must match `CIK##########-submissions-###.json` before they are fetched | Static types do not validate upstream data; a URL is never built from unchecked upstream text |
| D25 | `byAccession` maps accession → `FilingWithCompany`; an accession miss goes through the companies in config order, awaiting each one's cache entry (reused if fresh, including a load still in progress; loaded otherwise), and stops at the first hit; if a load fails during the search, the error propagates (502) | A 404 must mean "not found", never "could not check" |
| D26 | Sort: `filingDate` descending, then `accessionNumber` descending | Deterministic order for pagination |
| D27 | `EdgarUpstreamError` lives in `src/edgar/edgar.errors.ts` | Keeps the rule "nothing outside src/edgar imports edgar.types.ts" literally true; the error class carries no SEC format |
| D28 | ~~Dev-tooling advisories left as they are; no AI-use line~~ Superseded by PC2 | User decision 2026-12-06, reversed the same day after reading the reviewers' criteria |
| D29 | npm `overrides`: `glob` ^15.0.0 and `minimatch` ^11.0.10 | jest 30.5 and @nestjs/cli 12 (both latest) still depend on vulnerable ranges; the overrides clear all 19 advisories and every check stays green. TypeScript 7 (new native compiler) is not adopted yet |

---

## 6. Slices

Time budget: 120 minutes. Status: planned → red → green → reviewed → done.

| ID | Goal | Acceptance | Main files | Tests (red first) | Owner | Budget | Status |
|---|---|---|---|---|---|---|---|
| S0 | Scaffold: Nest 12 project (CommonJS, Jest), strict TS, `.nvmrc` and `engines`, `@nestjs/config`, class-validator, class-transformer, `.env.example`, companies config, `app.setup.ts` | A18, A20, A21 | package.json, tsconfig, src/main.ts, app.setup.ts, app.module.ts, config/env.validation.ts, companies.config.ts | src/config/env.validation.spec.ts (7 tests) | Lead | 15 min | **done** |
| S1 | Record fixtures; domain types; mapper (columns → Filing, `""` → null, URL, merge of pages, toCompany) | A10, A11, A17 | test/fixtures/*, domain/filing.ts, edgar.types.ts, edgar.mapper.ts | edgar.mapper.spec.ts | Lead (fixtures, tests), backend (code) | 15 min | **done** |
| S2 | EdgarClient: `loadCompany(ref)` returns domain types; User-Agent, padded CIK, timeout, limiter, `files[]` pages; runtime shape check of SEC JSON and of page names; every failure → EdgarUpstreamError | A11, A14, A15 | edgar.client.ts, domain/filing.ts (`CompanyFilings`) | edgar.client.spec.ts (14 tests, stubbed fetch) | backend | 15 min | **done** |
| S3 | FilingsStore: TTL cache, in-flight dedupe, no failure caching, sort, byAccession, findByAccession | A4, A13, A16 | filings.store.ts | filings.store.spec.ts (13 tests) | backend | 15 min | **done** |
| S4 | Company endpoint plus module wiring, ValidationPipe, 404 | A1, A2, A3 | filings.service.ts, filings.controller.ts, filings.module.ts | test/companies.e2e-spec.ts (5 tests) | backend | 10 min | **done** |
| S5 | Filing list: DTO, filters, paging, envelope, 400s | A5–A9 | list-filings.query.ts, filings.service.ts | filings.service.spec.ts (19), test/filings.e2e-spec.ts (20) | backend | 15 min | **done** |
| S6 | Single filing with company; accession 404 | A12, A13 | filings.service.ts, filings.controller.ts | test/filing.e2e-spec.ts (11) | backend | 10 min | **done** |
| S7 | 502 mapping end to end, no leaks | A14, A17 | filings.service.ts | test/upstream-errors.e2e-spec.ts (6) | Lead (no code needed) | 5 min | **done** |
| S8 | Harden and document: change-review, api-security-review, README, NOTES.md | A19 | README.md, NOTES.md, src/edgar/edgar.errors.ts | — | Lead | 10 min | **done** |
| S10 | Dependencies: remove the dev-tooling `npm audit` advisories with up-to-date versions, only if every check stays green; otherwise keep the documented explanation | A20, A21 | package.json, package-lock.json | full suite + build + lint + audit | Lead | 15 min | **done** |
| S11 | Transparency: publish plan, worklog, CLAUDE.md and .claude/; "How I used AI" in NOTES.md; prompt log; Co-Authored-By in commits | A19 | NOTES.md, README.md, docs/ai/ | — | Lead + user | 15 min | **done** |
| S9 | Quality gate and clean-checkout run (after commit approval) | A20, all | — | — | Lead | 10 min | **done** |

### Cut line (drop first, in this order, and record in NOTES.md "Next")
1. A test of the limiter's exact spacing (keep the test that requests are sequential).
2. Shortened example responses in the README (keep the curl calls).
3. The second e2e fixture company (keep AAPL; the accession miss path stays covered by store unit tests).

All acceptance rows A1–A21 stay above the cut line.

---

## 7. Open questions

| # | Question | Needed by |
|---|---|---|
| Q1 | Recording fixtures: **answered, Lead may record them** using `SEC_USER_AGENT` from the user's environment | S1 |
| Q2 | Installing dependencies in S0: **answered, yes** | S0 |
| Q3 | Fixture companies AAPL and NFLX: **answered, yes**. Note: NFLX turned out to have three older pages; its fixture keeps `recent` only, with `files` emptied (documented in test/fixtures/README.md) | S1 |

---

## 8. Plan changes

### PC1 (approved 2026-12-06): versions
Facts checked with `npm view` and nodejs.org:
- NestJS: the current major is **12** (`@nestjs/core` 12.6.3, `@nestjs/cli` 12.0.15). The plan said Nest 11.
- Node: the current active LTS is **26** (v26.14.0, "Lithium"). Installed locally: 16, 18, 21 and 25 (25 is not an LTS release).

Proposal:
- S0 scaffolds with NestJS 12 (current major; a new project should not start on the previous major). Context7 lookups use "NestJS 12".
- `.nvmrc` = `26` and `engines.node` = `>=26 <27`. Install Node 26 locally with `nvm install 26` and use it for all checks, so local results match a clean checkout.

### PC2 (approved 2026-12-06): transparency and dependencies
The reviewers' criteria (shared by the user) say candidates fail for "hiding or faking AI use" and "outdated or insecure dependencies", and that decisions are compared with the AI conversation. So:
- Publish docs/PLAN.md, docs/WORKLOG.md, CLAUDE.md, docs/CLAUDE-REFERENCES.md and .claude/ (agents and skills). Only `.claude/settings.local.json` and `CLAUDE.local.md` stay local.
- NOTES.md gets an honest "How I used AI" section; the user exports the conversation as a prompt log.
- Commits carry the Co-Authored-By trailer.
- New slice S10 retries the dependency advisories (D28 option A is withdrawn).
