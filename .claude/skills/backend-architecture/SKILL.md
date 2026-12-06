---
name: backend-architecture
description: Design the NestJS module layout, layer boundaries and data flow for the EDGAR Filings API (orchestrator phase 2).
when_to_use: After Gate A, or before a change that moves responsibilities between modules or layers.
---

# Backend architecture

## Inputs
The approved acceptance matrix in docs/PLAN.md, the architecture and file structure rules in CLAUDE.md, and the naming rules and templates in .claude/agents/backend.md. The design must be something `senior-backend-engineer` can build exactly as written.

## Steps
1. Map each layer to files using the CLAUDE.md layout:
   - Domain: `src/filings/domain/` (Filing, Company and list-result types; no Nest or SEC imports)
   - Application: `filings.service.ts` (filtering, sorting, pagination, not-found)
   - Infrastructure: `src/edgar/` (client, SEC types, mapper) and `filings.store.ts` (in-memory store, cache, accession index)
   - Transport: controllers and DTOs only
2. Check the dependency direction: controller → service → store → EdgarClient → mapper → domain. Nothing outside `src/edgar/` imports `edgar.types.ts`.
3. Describe the request flow for each endpoint, including failure behavior: unknown ticker → 404, unknown accession → 404, upstream error or timeout → 502, invalid query → 400.
4. Decide the open design points and write one line each: how the accession index is filled when a filing is requested before its company is loaded (bounded load of the six companies within the rate limit), the cache TTL default, the timeout default, the rate-limiting approach, where the company name comes from (the config avoids an upstream call for `GET /companies/:ticker`), and the cost of loading every `filings.files[]` page for filers with many pages, such as GS (first-request latency against completeness).
5. Add no abstraction CLAUDE.md does not require. The store class is the only swappable boundary.
6. Write the slice order (see the orchestrator) with acceptance-matrix IDs per slice.

## Output
The Design, Decisions and Slices sections of docs/PLAN.md (each slice with ID, goal, acceptance IDs, files, tests and status "planned"). Use `api-design` for the exact contract details.

## Next
**Gate B:** wait for the user to approve docs/PLAN.md. Then start the first slice with red tests (`backend-testing`).
