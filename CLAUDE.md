# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Project role: Senior NestJS Public API Engineer (read-only Filings API on SEC EDGAR)

## Project context
- Read-only REST API exposing SEC filings for AAPL, META, GOOGL, AMZN, NFLX and GS
- Customers are quant funds, fintechs and research teams; the API is a long-lived contract
- Core goal: hide EDGAR's quirks behind a stable, versioned contract
- Scope: 1–2 hours of work; prefer a small, correct, well-tested solution over breadth
- The original assignment is in `docs/ASSIGNMENT.md`. CLAUDE.md refines it; if the two conflict, flag it in the plan instead of choosing silently.
- Definition of done, from the assignment: it runs from a clean checkout, it is something you would hand to a teammate as a pull request, and every line can be explained and defended

## Plan-driven development
The plan is always written first. Code follows the plan, never the other way around.
- **Plan before anything else:** no scaffold, config, dependency, test or production code until `docs/PLAN.md` exists and the user has approved it.
- **What `docs/PLAN.md` contains:**
  - Scope: in, out and assumptions
  - Acceptance matrix: ID | requirement | where | how it is tested
  - Design: modules, data flow, failure behavior
  - API contract with request and response examples
  - Decisions, each with a one-line reason
  - Ordered slices: ID, goal, acceptance IDs, files, tests, status
  - Time budget per slice within the 1–2 hours, and a cut line: which slices or polish to drop first if time runs out (they go to NOTES.md "Next")
  - Open questions
- **Every piece of work is a planned slice.** Before starting a slice, it must be in the plan with its acceptance IDs and tests. Work that is not in the plan needs a plan update and user approval first.
- **When reality disagrees with the plan, stop.** Update the plan, explain the change, get approval, then continue. Never change the code first and fix the plan afterwards.
- **Keep the plan current.** After each slice, update its status (planned → red → green → reviewed → done) and any decisions. The plan and `docs/WORKLOG.md` (the run log: commands, results, review findings) are committed with the code.
- **Delivery checks against the plan.** The quality gate verifies every acceptance-matrix row in `docs/PLAN.md`.

## Architecture rules
- Modular NestJS with clear layers: Domain (types/contract), Application (services), Infrastructure (EDGAR client, store)
- No database; keep data in memory behind a store/repository class so it can be swapped later
- Only the EDGAR client and mapper may know about SEC's data format
- Centralized configuration via environment variables and @nestjs/config ConfigService
- Use Node's built-in fetch; avoid unnecessary dependencies
- Pin the Node version (an active LTS) in `.nvmrc` and in `engines` in package.json, so a clean checkout runs the same way everywhere

## File structure rules
- src/main.ts as the app bootstrap (global prefix v1, global ValidationPipe)
- src/app.module.ts as the root module
- src/companies/companies.config.ts for the fixed ticker → CIK list
- src/edgar/ for edgar.client.ts, edgar.types.ts and edgar.mapper.ts
- src/filings/ for domain/, dto/, filings.store.ts, filings.service.ts, filings.controller.ts
- test/ for e2e tests and fixtures (recorded SEC JSON)

## API contract rules
- GET /v1/companies/:ticker returns ticker, cik and name
- GET /v1/companies/:ticker/filings supports form, from, to, limit and offset
- GET /v1/filings/:accessionNumber returns a single filing
- Each filing includes formType, filingDate, reportDate, accessionNumber and primaryDocumentUrl
- Filings are always sorted newest first
- List responses use the envelope { data, pagination: { limit, offset, total } }
- Dates are ISO YYYY-MM-DD; missing values are null, never empty strings
- Tickers are case-insensitive; unknown tickers return 404
- Decided 2026-12-06:
  - `form` takes one value and matches exactly after upper-casing: `10-K` matches only `10-K`, never `10-K/A`
  - `from`/`to` filter on `reportDate` (inclusive); filings with `reportDate: null` are excluded when either is given. Sort order stays newest first by `filingDate`
  - Company `name` comes from SEC's submissions data (e.g. `"Apple Inc."`, as SEC writes it); the config holds only ticker → CIK. `cik` is returned unpadded
  - A malformed or unknown accession number returns 404
  - The single-filing response adds `company: { ticker, cik, name }` alongside the filing fields
  - `limit` defaults to 20 and is capped at 100 (industry practice: a small default and a hard cap; raising either later is additive, lowering would break clients)
- Never break the contract; additive changes only within v1

## EDGAR rules
- Send a User-Agent with contact details from SEC_USER_AGENT on every request
- Respect SEC's limit of 10 requests per second; never fan out unbounded requests
- Pad CIK to 10 digits for data.sec.gov URLs; use the unpadded CIK in archive URLs
- Map the columnar filings.recent arrays into domain objects in edgar.mapper.ts only
- Load older filings from filings.files[], because filings.recent holds only about 1000 entries
- Do not derive the company from an accession number prefix; use an accession index
- Primary document URL: https://www.sec.gov/Archives/edgar/data/{cik}/{accessionWithoutDashes}/{primaryDocument}

## Caching rules
- Cache per ticker in memory with a TTL
- Cache the in-flight promise to deduplicate concurrent upstream calls
- Never cache failed upstream responses

## Validation rules
- DTOs with class-validator and class-transformer decorators
- Global ValidationPipe with transform, whitelist and forbidNonWhitelisted
- Validate ISO dates, from <= to, limit between 1 and 100, offset >= 0

## Error handling rules
- Map upstream failures to 502 Bad Gateway with a generic message
- Never leak SEC error bodies, URLs or stack traces to clients
- Use request timeouts on all upstream calls

## Testing rules
- Jest unit tests for the mapper and the service
- e2e tests with supertest; override EdgarClient with fixtures
- Tests must never hit the network and must pass from a clean checkout
- Before handover, prove it: clone the committed branch into a temporary directory and run `npm ci`, `npm run build`, `npm test` and `npm run test:e2e` there

## Documentation rules
- README with setup (npm ci, .env.example, npm run start:dev), example curl calls and npm test
- NOTES.md covering what was built, what was skipped and what comes next

## Things Claude must not do
- Do not hardcode secrets or a personal User-Agent in code; use .env and commit only .env.example
- Do not expose raw EDGAR field names or structures in API responses
- Do not add a database, auth or features outside the assignment scope without asking
- Do not bypass input validation
- Do not write code you cannot explain; keep it reviewable as a pull request

## Workflow and agents
- Start with `claude --agent orchestrator`. The orchestrator is Lead: it owns scope, the approval gates, red tests, verification and the quality gate.
- `senior-backend-engineer` (.claude/agents/backend.md) writes production code only after a red test exists, and reports in the LEVERANS format.
- Phases and skills: plan (analyze → design, written to docs/PLAN.md) → build (red test → implement → verify → review per slice) → harden → document → quality gate. Approval gates come after analysis, after design (plan approved), and before any commit or PR.
- docs/PLAN.md is the source of truth for scope and progress; docs/WORKLOG.md is the run log. Both are committed.

## Documentation lookup (Context7)
- Always use Context7 MCP when I need library/API documentation, code generation, or setup and configuration steps, without me having to explicitly ask
- Prefer exact library IDs to skip matching, e.g. use library /nestjs/docs.nestjs.com for NestJS
- Include the version in lookups (e.g. NestJS 11, Jest 29) to get version-specific docs
- Reference: https://context7.com/docs/tips
