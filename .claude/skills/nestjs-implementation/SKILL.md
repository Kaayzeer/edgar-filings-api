---
name: nestjs-implementation
description: Make a red slice green in NestJS for the EDGAR Filings API — modules, controllers, providers, DTOs, config and exception mapping, following the backend.md templates and naming.
when_to_use: Used by senior-backend-engineer in phase 3 once red tests exist for a slice; also for refactors of modules, providers, DTOs or bootstrap code.
---

# NestJS implementation

CLAUDE.md sets the rules, and .claude/agents/backend.md sets the naming and templates. Follow both exactly.

## Precondition
The slice is in the approved docs/PLAN.md, and there is a failing test for it. If either is missing, stop and report to Lead; never write production code first. If the plan turns out to be wrong or incomplete, report it under `AVVIKELSER FRÅN UPPDRAG` instead of working around it.

## Rules
- File names and classes: `src/filings/domain/filing.ts` (`Company`, `Filing`, `Paginated<T>`), `src/filings/dto/list-filings.query.ts` (`ListFilingsQuery`), `filings.service.ts`, `filings.store.ts`, `filings.controller.ts`, and `src/companies/companies.config.ts`.
- `main.ts`: global prefix `v1`, global `ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true })`. Put both in one exported `configureApp(app)` so e2e tests apply the same setup.
- Configuration only through `ConfigModule` and `ConfigService`: `SEC_USER_AGENT` is required (fail at startup if missing); timeout, cache TTL and rate limit have documented defaults. Keep `.env.example` in sync.
- Controllers are thin (see the backend.md template). Filters use only validated DTO fields.
- `EdgarClient` is an injectable provider, so e2e tests can call `overrideProvider(EdgarClient)`.
- Errors: unknown ticker or accession → `NotFoundException`; `from > to` → `BadRequestException`; upstream error or timeout → `BadGatewayException` with a generic message. Log details server-side only.
- Use `edgar-integration` for SEC data and `store-and-cache` for `FilingsStore`.
- Add no dependency yourself. If one is needed, report it under `AVVIKELSER FRÅN UPPDRAG`.

## Done when
The slice tests and the whole suite are green, `npx tsc --noEmit -p tsconfig.json` is clean (`typescript-quality`), and the LEVERANS report to Lead is written.
