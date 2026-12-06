---
name: api-security-review
description: Review the EDGAR Filings API for leaks, input-validation gaps, outbound-request risks, secret handling and resource exhaustion. Named api-security-review so it does not shadow the built-in /security-review.
when_to_use: In phase 4 after change-review, or before any delivery or PR.
---

# API security review

Read first; change only what a finding requires. Do not add authentication: it is out of scope.

## Checklist
- **Input:** every query and path parameter goes through a DTO or a pipe; `forbidNonWhitelisted` is active; the ticker is checked against the fixed list before it is used in any URL; the accession number is matched to a strict pattern before lookup (a miss returns 404, per the contract).
- **Outbound requests:** only `data.sec.gov` and `sec.gov` hosts; URLs built from the companies config and the CIK, never from raw user input; a timeout on every call; the rate limiter is shared.
- **Leaks:** 4xx and 5xx bodies contain no SEC URLs, SEC body text, stack traces or the User-Agent value. Check the exception paths and any global filter.
- **Secrets:** `SEC_USER_AGENT` is read only from the environment; no real value in code, tests, fixtures or `.env.example`; `.env` is gitignored.
- **Resource use:** `limit` ≤ 100; the cache is bounded by the six tickers; a failing upstream does not trigger retry storms; the accession-miss path cannot loop.
- **Dependencies:** run `npm audit --omit=dev` only if the user approves network access. Separate advisories from findings that can actually be exploited in this API.

## Output
Findings with severity, `file:line`, impact and the smallest fix, plus a short note of what was checked and found clean. Record them in docs/WORKLOG.md.

## Next
`backend-documentation`.
