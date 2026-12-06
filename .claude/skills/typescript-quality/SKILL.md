---
name: typescript-quality
description: Keep the EDGAR API's TypeScript strict and honest — precise types, explicit nulls, safe parsing of SEC JSON, and handled async errors.
when_to_use: After writing code in each slice, when reviewing types, or when tsc or ESLint reports errors.
---

# TypeScript quality

## Rules
- `strict` stays on in tsconfig. Never weaken tsconfig or lint rules to make an error go away.
- No `any`, no non-null `!`, and no `as` casts on external data. SEC JSON starts as `unknown` or a loosely typed SEC type, and the mapper narrows it.
- Nullable contract fields are typed `string | null`, never optional `?` and never `""`.
- Domain types in `src/filings/domain/` import nothing from Nest or `src/edgar/`.
- Every promise is awaited or returned. The in-flight cache must clean up in `finally` or `catch`.
- Static types do not validate runtime input: query input is checked by the DTOs, and SEC data by the mapper.

## Check
Run `npx tsc --noEmit -p tsconfig.json` and `npm run lint` (without `--fix` during review). Report the failures you find; do not hide them.

## Next
Back to the slice loop in `nestjs-implementation`.
