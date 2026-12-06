---
name: quality-gate
description: Final delivery check for the EDGAR Filings API — build, typecheck, lint, unit and e2e tests, acceptance matrix and git state, all with evidence.
when_to_use: In phase 6 before handing over, committing or opening a PR, or when the user asks "is it done?".
---

# Quality gate

A gate passes only on evidence from this session.

## Run, in order (use npm, as the repo does)
1. `npm ci`, only if node_modules is missing or out of date.
2. `npm run build`
3. `npx tsc --noEmit -p tsconfig.json`
4. `npm run lint` (do not let it auto-fix during the gate; if the script has `--fix`, run `npx eslint "{src,test}/**/*.ts"` instead)
5. `npm test`
6. `npm run test:e2e`
7. `git status` and `git diff --stat`: no `.env`, no stray files, no `.only` or skipped tests (`grep -rn "\.only(\|\.skip(\|xit(" src test`).

## Clean checkout (after Gate C, on the committed branch)
`git clone <repo path> <scratch dir>/edgar-clean`, then in that directory: `npm ci`, `npm run build`, `npm test`, `npm run test:e2e`. Also check that the README setup steps work exactly as written, using a placeholder `SEC_USER_AGENT`. Until this has run, report the item as "not run" and the gate as not ready for a PR.

## Then check
- Each row of the acceptance matrix in docs/PLAN.md: pass, with its test or evidence, or fail. Every slice in the plan is "done".
- README and NOTES.md match the code (`backend-documentation`).
- Open findings from `change-review` and `api-security-review`.

If something fails, fix it within the approved scope and rerun that check. Anything that needs new scope goes to the user.

## Output
A table of check, command, result (passed / failed / not run / not available) and note; acceptance coverage; open risks; and a recommendation (ready / not ready). Add the table to docs/WORKLOG.md.

## Next
**Gate C:** the user decides about commit or PR. Do not commit or push without being asked.
