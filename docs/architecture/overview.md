# CampusOS — Architecture Overview (Phase 1)

CampusOS is organized as a **pnpm workspace monorepo** with strict separation between the frontend web application, the backend REST API, the shared database package, and shared build/lint configuration.

## Workspace Packages

| Package               | Path                | Responsibility                                                                                |
| --------------------- | ------------------- | --------------------------------------------------------------------------------------------- |
| `@campus-os/web`      | `apps/web`          | Next.js (App Router) frontend, React Server Components by default, Tailwind CSS.              |
| `@campus-os/api`      | `apps/api`          | Express.js REST API, Zod environment/request validation, security middleware, health checks.  |
| `@campus-os/database` | `packages/database` | Prisma schema, Prisma Client generation, `pg` connection pool, database connectivity helpers. |
| `@campus-os/config`   | `packages/config`   | Shared strict `tsconfig` presets and shared ESLint flat configuration.                        |

## Component Interaction

```
Browser / Client
       │
       ▼  HTTPS (NEXT_PUBLIC_API_URL)
┌─────────────────────────┐       REST / JSON       ┌──────────────────────────┐
│  @campus-os/web         │ ──────────────────────► │  @campus-os/api          │
│  Next.js App Router     │                         │  Express 5 + Zod + Helmet│
└─────────────────────────┘                         └──────────────────────────┘
                                                                 │
                                                                 │ Workspace Import
                                                                 ▼
┌─────────────────────────┐                         ┌──────────────────────────┐
│  @campus-os/config      │  Shared TS/ESLint       │  @campus-os/database     │
│  tsconfig + eslint      │ ◄ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ │  Prisma 7 + @prisma/pg   │
└─────────────────────────┘                         └──────────────────────────┘
                                                                 │
                                                                 │ TCP / SSL (DATABASE_URL)
                                                                 ▼
                                                    ┌──────────────────────────┐
                                                    │  PostgreSQL 17           │
                                                    │  Docker (dev) / Managed  │
                                                    └──────────────────────────┘
```

## Key Architectural Boundaries

1. **No direct database access from `apps/web`:**
   `apps/web` does not import `@campus-os/database` or read `DATABASE_URL`. All data persistence and validation live behind `@campus-os/api`.

2. **Environment isolation:**
   - Only `NEXT_PUBLIC_*` variables are exposed to browser bundles.
   - `DATABASE_URL` and server secrets belong strictly to `apps/api` and `packages/database` (CLI migrations).
   - Local `.env` files are loaded only in non-production modes; production deployments inject environment variables via platform settings.

3. **App vs. Server separation in `apps/api`:**
   - `src/app.ts` builds and exports `createApp()` without binding a network port, enabling fast, isolated HTTP tests.
   - `src/server.ts` starts the HTTP listener and registers `SIGINT`/`SIGTERM` handlers for graceful HTTP and PostgreSQL pool shutdown.

4. **Shared database client singleton:**
   - `packages/database` exposes `getPrismaClient()`, `checkDatabaseConnection()`, and `disconnectDatabase()` backed by `@prisma/adapter-pg` and `pg.Pool`, caching the client on `globalThis` to prevent connection pool exhaustion during development reloads.
