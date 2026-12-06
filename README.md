# Filings API on SEC EDGAR

A small, read-only REST API (NestJS, TypeScript) that exposes SEC filings for Apple (AAPL), Meta (META), Alphabet (GOOGL), Amazon (AMZN), Netflix (NFLX) and Goldman Sachs (GS). It hides EDGAR's quirks behind a versioned contract (`/v1`). Data is read from SEC's submissions API and kept in memory; there is no database.

## Reviewing the code
The commits are already on `main`. To read the whole build as one diff, see [pull request #1](https://github.com/Kaayzeer/edgar-filings-api/pull/1): it compares the finished API with the starting point (the assignment and project setup). Commit by commit it follows the slices in `docs/PLAN.md`. It is for review only and will not be merged.

## Requirements
- Node.js 26 (pinned in `.nvmrc`; with nvm: `nvm use`)
- npm

## Setup and run
```bash
nvm use                 # Node 26
npm ci
cp .env.example .env    # then set SEC_USER_AGENT to your name and e-mail
npm run start:dev       # http://localhost:3000/v1
```

SEC asks every automated client to identify itself with a `User-Agent` that holds contact details (https://www.sec.gov/os/accessing-edgar-data). The app refuses to start without `SEC_USER_AGENT`.

### Configuration
| Variable | Default | Meaning |
|---|---|---|
| `SEC_USER_AGENT` | (required) | Sent on every SEC request, e.g. `"Jane Doe jane@example.com"` |
| `PORT` | `3000` | HTTP port |
| `SEC_TIMEOUT_MS` | `10000` | Timeout per SEC request |
| `CACHE_TTL_MS` | `600000` | How long a company's filings stay cached (10 minutes) |
| `SEC_MIN_INTERVAL_MS` | `125` | Minimum time between SEC requests (≈ 8 req/s); values below 100 are refused, since SEC allows at most 10 req/s |

## API (v1)

### Look up a company
```bash
curl http://localhost:3000/v1/companies/aapl
```
```json
{ "ticker": "AAPL", "cik": "320193", "name": "Apple Inc." }
```
Tickers are case-insensitive. Any ticker outside the six returns `404`.

### List a company's filings
```bash
curl "http://localhost:3000/v1/companies/AAPL/filings?form=10-K&from=2024-01-01&to=2025-12-31&limit=2&offset=0"
```
```json
{
  "data": [
    {
      "accessionNumber": "0000320193-25-000079",
      "formType": "10-K",
      "filingDate": "2025-10-31",
      "reportDate": "2025-09-27",
      "primaryDocumentUrl": "https://www.sec.gov/Archives/edgar/data/320193/000032019325000079/aapl-20250927.htm"
    },
    {
      "accessionNumber": "0000320193-24-000123",
      "formType": "10-K",
      "filingDate": "2024-11-01",
      "reportDate": "2024-09-28",
      "primaryDocumentUrl": "https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm"
    }
  ],
  "pagination": { "limit": 2, "offset": 0, "total": 2 }
}
```

| Parameter | Rules |
|---|---|
| `form` | Optional. One form type, case-insensitive, exact match: `10-K` does not include `10-K/A` |
| `from`, `to` | Optional. `YYYY-MM-DD`, inclusive, applied to `reportDate`. Filings without a report date are left out when a range is given. `from` must not be after `to` |
| `limit` | Optional. 1–100, default 20 |
| `offset` | Optional. ≥ 0, default 0 |

Filings are always sorted newest first by `filingDate`. `total` counts all matches before paging. Missing values are `null`, never empty strings.

### Fetch one filing
```bash
curl http://localhost:3000/v1/filings/0000320193-26-000026
```
```json
{
  "accessionNumber": "0000320193-26-000026",
  "formType": "10-K",
  "filingDate": "2026-11-03",
  "reportDate": "2026-09-26",
  "primaryDocumentUrl": "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm",
  "company": { "ticker": "AAPL", "cik": "320193", "name": "Apple Inc." }
}
```
An unknown or malformed accession number returns `404`.

### Errors
| Status | When |
|---|---|
| `400` | Invalid query: bad date, `from` after `to`, `limit` outside 1–100, negative `offset`, an unknown parameter |
| `404` | Unknown ticker, or unknown or malformed accession number |
| `502` | SEC failed, timed out or returned unexpected data. The body is always `{ "statusCode": 502, "message": "Upstream service unavailable", "error": "Bad Gateway" }`; details go to the server log only |

## Tests
```bash
npm test            # unit tests
npm run test:e2e    # HTTP tests against the real app with recorded SEC data
npm run test:cov    # unit tests with coverage
```
Tests never call SEC: they use trimmed, real SEC responses in `test/fixtures/` (see its README), and they need no `.env`.

Other checks: `npm run build`, `npm run lint`, `npx tsc --noEmit -p tsconfig.json`.

## Layout
```
src/
  main.ts, app.setup.ts, app.module.ts   bootstrap; /v1 prefix and validation shared with e2e tests
  config/          environment validation
  companies/       the fixed ticker → CIK list
  edgar/           the only code that knows SEC's format: HTTP client, SEC types, mapper
  filings/         domain types, query DTO, in-memory store (cache), service, controller
test/              e2e tests, fake SEC client, fixtures
```

See `NOTES.md` for what was built, the main decisions, what was skipped, what comes next and how AI was used. The original assignment is in `docs/ASSIGNMENT.md`; the plan and decision log are in `docs/PLAN.md`, the run log in `docs/WORKLOG.md`, and the AI setup in `CLAUDE.md` and `.claude/`.
