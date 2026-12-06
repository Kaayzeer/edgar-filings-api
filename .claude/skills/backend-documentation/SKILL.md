---
name: backend-documentation
description: Write the README and NOTES.md for the EDGAR Filings API from the actual code, scripts and contract.
when_to_use: In phase 5, or when scripts, environment variables or the contract change.
---

# Backend documentation

Document only what exists. Read package.json scripts, `.env.example`, the controllers and docs/PLAN.md (contract, decisions, slices) first.

## README.md
1. One paragraph: what the API does, which six companies, and that it is read-only and versioned (v1).
2. Setup: Node version (as in `.nvmrc`), `npm ci`, `cp .env.example .env`, setting `SEC_USER_AGENT` (format "Name contact@example.com", with a placeholder only), `npm run start:dev`.
3. Configuration table: each variable, its default and what it means.
4. Example `curl` calls for all three endpoints with filters and pagination, and a shortened example response.
5. Tests: `npm test` and `npm run test:e2e`, noting that they run offline on fixtures.

## NOTES.md (the assignment's "short note on what you built, what you skipped and what you would do next"; keep it short)
- **Built:** endpoints, the layers, and how the cache, de-duplication and accession index work.
- **Decisions and trade-offs:** one line each (in-memory store, TTL, rate limiter, `form` matching, default `limit`), taken from docs/PLAN.md.
- **Skipped:** what was left out and why, for example a database, auth, OpenAPI or retries.
- **Next steps:** concrete, in priority order, including anything beyond the plan's cut line.
- **AI use:** the assignment allows AI tools. Ask the user whether to add a one-line note on how they were used.

## Check
Run each command in the README that can run offline. Mark the ones that were not run. Never write a real User-Agent or secret.

## Next
`quality-gate`.
