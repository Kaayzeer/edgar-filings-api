# Notes

## What I built
A read-only NestJS API with three endpoints under `/v1`: look up a company by ticker, list its filings (newest first, one form type, a `reportDate` range, offset pagination), and fetch one filing by accession number, including its company.

How it hides EDGAR's quirks:
- **One boundary for SEC's format.** Only `src/edgar/` knows SEC's columnar JSON. The mapper turns it into domain objects with contract names: `formType` instead of `form`, `null` instead of `""`, and a full sec.gov document link built from the unpadded CIK and the accession number without dashes.
- **Complete history.** `filings.recent` holds only about 1,000 filings, so the client also loads every older page in `filings.files[]`. Apple's oldest 10-Ks come from there.
- **Untrusted upstream data.** SEC JSON is shape-checked at runtime. Older page names must look like `CIK##########-submissions-###.json` before they are fetched, so no URL is built from unchecked data.
- **Fair use of SEC.** Every request sends `SEC_USER_AGENT`, has a 10 s timeout and goes through one shared limiter (at least 125 ms between request starts, ≈ 8 req/s, under SEC's 10 req/s). There is no parallel fan-out.
- **Cache.** In memory, per ticker, with a 10-minute TTL. It caches the in-flight promise, so concurrent requests share one load, and failures are never cached.
- **Accession lookup.** An index from accession number to filing and company. The company is never derived from the accession prefix: it belongs to the filer agent, and Apple has filings with prefixes such as `0001140361` and even `9999999997`. A miss goes through the six companies in order and reuses cached or in-flight loads.
- **Errors.** Unknown ticker or accession → 404. Invalid input → 400. Any SEC failure → a generic 502, with details in the server log only.

Testing: 69 unit tests and 42 e2e tests. They run offline on real, trimmed SEC responses recorded on 2026-12-06, and the e2e tests run the real app with only the SEC client replaced. The work was planned first (`docs/PLAN.md`, with a decision log) and built test-first, in small slices (`docs/WORKLOG.md` records every check that was run).

## Decisions worth knowing
| Decision | Why |
|---|---|
| `form` takes one value with an exact match (`10-K` ≠ `10-K/A`) | Predictable; amendments are separate filings |
| The date range filters on `reportDate`; the sort stays on `filingDate` | `reportDate` can be null, so `filingDate` keeps "newest first" well defined |
| `limit` defaults to 20 and is capped at 100 | A small default and a hard cap; raising either later is backward compatible, lowering is not |
| A malformed accession number is a 404, not a 400 | One answer for "no such filing", and no upstream call for junk input |
| All older pages are loaded on a company's first request | Correct `total` and full history, at the cost of a slower first request |
| A failed load during an accession search returns 502, not 404 | 404 must mean "not found", never "could not check" |
| The company name comes from SEC; the config holds only ticker → CIK | One source of truth |
| NestJS 12 with CommonJS and Jest, Node 26 (active LTS) | Current versions; Jest as the assignment setup requires |
| npm `overrides` for `glob` and `minimatch` | The latest Jest and Nest CLI still pull in versions with known advisories; the overrides bring `npm audit` to 0, and all tests and builds pass |

## What I skipped
- Persistence, auth, OpenAPI/Swagger, Docker, metrics, health checks.
- Retries with backoff on SEC errors: a failure returns 502 right away, and the next request tries again.
- Cursor pagination: offset pagination can shift when new filings arrive between two requests.
- Rate limiting of our own API, and a cap on unknown-accession searches. Today each search for an unknown accession number can load up to six companies, at most once per cache TTL.
- TypeScript 7 (the new native compiler, a major release): the project stays on TypeScript 6, which Nest 12 scaffolds.

## What I would do next
1. Load older pages lazily, only when a query reaches them. Against live SEC, the first Goldman Sachs request took about 8 s (all older pages, sequential at ≈ 8 req/s); later requests were served from the cache in about 20 ms.
2. Keep serving stale cache entries while a refresh runs in the background (stale-while-revalidate), and retry SEC with backoff.
3. Add an OpenAPI description generated from the DTOs, so customers get a machine-readable contract.
4. Add a health endpoint, structured logging with request IDs, and metrics for SEC latency and errors.
5. Support several form types per request (`form=10-K,8-K`) as an additive change.
6. Remove the `glob` and `minimatch` overrides once Jest and the Nest CLI ship patched dependencies, and evaluate TypeScript 7.

## How I used AI
I used Claude Code (Claude Opus 5.5) throughout, and I want to be open about what it did and what I did. The full conversation is in `docs/ai/prompt-log.md`.

**How I set it up.** Before any code, I wrote the project rules in `CLAUDE.md` (contract, EDGAR rules, caching, validation, testing) and the implementer agent in `.claude/agents/backend.md` (naming, templates, test-first, scope discipline). I had Claude adapt a downloaded skills kit to this project (`.claude/skills/`) and made the workflow plan-driven: no code before an approved plan, and no plan change without my approval.

**What I decided.** Claude listed the open questions in the assignment; I answered them:
- `form` takes one value with an exact match, so `10-K` excludes `10-K/A`.
- The date range applies to `reportDate`.
- The company name comes from SEC.
- A malformed accession number returns 404.
- The single-filing response includes the company.
- `limit` defaults to 20, capped at 100. I first said 100 as the default, asked what best practice is, then chose the industry default.

I approved the plan, and the switch to NestJS 12 and Node 26 when the versions in the plan turned out to be outdated. After reading how submissions are reviewed, I reversed my first choice to keep the AI files private, and asked for the dependency advisories to be fixed instead of documented.

**What I questioned.** When Claude said the API needs `SEC_USER_AGENT` to fetch SEC data, I asked where that came from. It turned out to be SEC's fair-access policy plus my own `CLAUDE.md`, not a hard technical block. Claude corrected its claim, and I then supplied my own User-Agent to record the fixtures.

**What Claude did.** It wrote the plan draft, the tests and the code. A main "Lead" session wrote failing tests first; a separate implementer agent made them pass; Lead re-ran every check itself instead of trusting the report. It also proposed the technical defaults (10-minute cache, 10 s timeout, 125 ms between SEC requests, loading older pages up front), which I accepted.

**How the output was checked.** Every slice went red → green → review, with the commands and results logged in `docs/WORKLOG.md`. The reviews found and fixed three real issues:
- An accession lookup could wrongly return 404 while another request was still loading that company.
- The SEC types declared fields that the runtime checks never verified.
- The service imported from the SEC-format module, which breaks the layering rule.

A mutation check (temporarily breaking the 502 mapping) confirmed that the error tests actually catch regressions.

