---
name: assignment-analysis
description: Turn the EDGAR Filings API assignment into a scoped acceptance matrix before any code is written (orchestrator phase 1).
when_to_use: At the start of the project, when requirements change, or when asked "what exactly do we need to build?".
---

# Assignment analysis

## Inputs
- docs/ASSIGNMENT.md (the original assignment) and the rules in CLAUDE.md, which refine it
- Existing files: package.json, src/, test/

## Steps
1. List the requirements as four groups: **mandatory** (CLAUDE.md contract, EDGAR, caching, validation, error, testing and documentation rules), **excluded** (database, auth, frontend, extra features), **optional** (only if time remains in the 1–2 hour scope), **assumptions**.
2. For each mandatory requirement, write one row: `ID | requirement | where it is implemented | how it is tested`. Example: `C3 | unknown ticker → 404 | CompaniesConfig + service | e2e: GET /v1/companies/XXX`.
3. Mark ambiguities. Ask only when the answer changes correctness or the contract; otherwise record a reversible assumption with its reason.
4. Flag any conflict between docs/ASSIGNMENT.md and CLAUDE.md.
5. Trace every bullet of the assignment to at least one matrix row: company by ticker; list newest first; form filter; date range; pagination; the five filing fields including the sec.gov link; single filing by accession number; TypeScript and NestJS; in-memory; run instructions; the note on built, skipped and next; clean checkout; PR quality.
6. These ambiguities were settled by the user on 2026-12-06 and are in CLAUDE.md under "Decided". Copy them into the plan's Decisions section; do not reopen them:
   - `form`: one value per request, or several ("10-K or 8-K")? backend.md treats several as out of scope.
   - Does `10-K` also match amendments (`10-K/A`)?
   - Does the date range apply to `filingDate` (default) or `reportDate`?
   - Does the company name come from the config or from SEC?
   - Malformed accession number: 400 or 404?
   - Should the single-filing response also identify the company (an additive field)?
   - Default and maximum `limit`.
7. Draft a time budget per slice that fits 1–2 hours, and a cut line.

## Output
Create docs/PLAN.md with the sections Scope, Acceptance matrix and Open questions (design follows in phase 2). Show it to the user in short form.

## Next
Stop. **Gate A:** wait for user approval, then go to `backend-architecture`.
