---
name: change-review
description: Self-review the EDGAR API diff for bugs, contract breaks, layer violations and needless complexity before moving on. Named change-review so it does not shadow the built-in /code-review.
when_to_use: At the end of every phase 3 slice (slice diff), and in phase 4 on the full diff.
---

# Change review

This review runs in the main context. An independent review is the orchestrator's decision and needs user approval.

## Steps
1. Read `git diff` (and `git diff --staged`), the callers of changed code, and the related tests.
2. Check, in this order:
   - **Contract:** field names, `null` vs `""`, newest-first sort, envelope, status codes, case-insensitive ticker. Compare with CLAUDE.md and the Contract section of docs/PLAN.md. Anything in the diff that no planned slice covers is a finding.
   - **Boundaries:** SEC field names or `edgar.types` used outside `src/edgar/`; business logic in controllers.
   - **Async:** in-flight promise cleanup on failure, failures never cached, timeouts on every fetch, no unbounded `Promise.all`.
   - **Edge cases:** empty `files[]`, filters that match nothing, `offset` ≥ `total`, `from == to`.
   - **backend.md:** naming and file locations, domain language (no `document`, `report` or `submission`), files only inside the allowed paths, filters built from validated DTO fields only, and no unreported scope additions.
   - **Simplicity:** abstractions or dependencies CLAUDE.md does not ask for.
3. Verify each finding by reading the code or running a test. Drop findings you cannot support.

## Output
A list: severity (blocker / should-fix / nit), `file:line`, what goes wrong and how, suggested fix. Fix blockers within the approved scope and rerun the affected tests. Note the result in docs/WORKLOG.md.

## Next
In phase 3: the next slice. In phase 4: `api-security-review`.
