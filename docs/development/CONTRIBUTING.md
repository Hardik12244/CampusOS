# Contributing to CampusOS

Thank you for contributing to CampusOS. Please follow these conventions to keep the codebase clean, predictable, and easy to review.

## Branch Naming

Use short, descriptive branch names with a type prefix:

- `feat/<short-description>` — new features (e.g. `feat/student-auth-schema`)
- `fix/<short-description>` — bug fixes (e.g. `fix/api-ready-status-code`)
- `chore/<short-description>` — tooling, dependencies, CI (e.g. `chore/update-eslint-config`)
- `docs/<short-description>` — documentation updates (e.g. `docs/deployment-guide`)
- `refactor/<short-description>` — code restructuring without behavior change

## Commit Conventions

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<optional-scope>): <imperative summary>
```

Examples:

- `feat(api): add student profile endpoint`
- `fix(web): handle missing api url in error boundary`
- `chore(db): add initial student migration`
- `docs(readme): clarify local postgres setup`

## Pull Request Process

1. Branch off the latest `main`.
2. Keep pull requests focused on a single concern.
3. Run all local verification checks before opening or updating a PR:
   ```bash
   pnpm format:check
   pnpm lint
   pnpm typecheck
   pnpm test
   pnpm build
   ```
4. Ensure CI passes on GitHub Actions before requesting final merge.
5. Do not merge with failing checks or skipped TypeScript/ESLint rules.

## Code Review Expectations

- **Strict TypeScript:** Avoid `any`; model inputs and outputs explicitly.
- **Validation:** Validate external inputs (environment variables, request bodies, params, query strings) with Zod.
- **Modularity:** Keep route handlers thin; separate config, middleware, routing, and business logic.
- **No dead code:** Remove unused imports, dependencies, and placeholder stubs before requesting review.
- **Security:** Never return internal error stacks, SQL details, or credentials in HTTP responses.

## Database Migration Rules

- All schema changes belong in `packages/database/prisma/schema.prisma`.
- Never manually edit already-applied migration files in `packages/database/prisma/migrations/`.
- Generate a migration for every schema change during development:
  ```bash
  pnpm db:migrate
  ```
- Commit the generated migration SQL files alongside `schema.prisma`.
- In production/staging, apply migrations strictly via:
  ```bash
  pnpm db:migrate:deploy
  ```
- Never run `prisma db push` against production databases.

## Environment Variable Rules

- Never commit `.env` or `.env.*` files (only `.env.example` is tracked).
- Add every new variable to `.env.example` with a safe placeholder and clear comment indicating whether it belongs to `apps/web`, `apps/api`, or `packages/database`.
- Validate all new backend variables in `apps/api/src/config/env.ts` using Zod.
- Never prefix private values (such as `DATABASE_URL`, JWT secrets, or API keys) with `NEXT_PUBLIC_`.
