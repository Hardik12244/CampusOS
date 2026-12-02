# CampusOS

**One platform. Everything happening inside your college.**

CampusOS is a college-focused student platform and marketplace. This repository currently implements **Phase 1: Technical Foundation** — setting up the monorepo, Next.js frontend, Express.js REST API, PostgreSQL + Prisma database layer, code quality tooling, Docker setup, and CI pipeline.

---

## Technology Stack

- **Frontend (`apps/web`):** Next.js (App Router), React, TypeScript, Tailwind CSS, ESLint
- **Backend (`apps/api`):** Node.js, Express.js, TypeScript, Zod, Helmet, CORS, Morgan
- **Database (`packages/database`):** PostgreSQL, Prisma ORM (`@prisma/client` + `@prisma/adapter-pg`)
- **Tooling:** pnpm workspaces, Docker & Docker Compose, ESLint, Prettier, GitHub Actions

---

## Repository Structure

```text
CampusOS/
├── apps/
│   ├── web/                        # Next.js frontend (App Router, Tailwind CSS)
│   │   ├── public/
│   │   └── src/
│   │       ├── app/                # Root layout, page, error boundaries, not-found
│   │       └── lib/                # Public environment validation
│   └── api/                        # Express.js REST API
│       └── src/
│           ├── config/             # Zod environment validation
│           ├── middleware/         # Request logger, 404 handler, error handler
│           ├── routes/             # API route definitions (/api/health, /api/health/ready)
│           ├── utils/              # Structured logger
│           ├── app.ts              # Express app factory
│           ├── app.test.ts         # API integration tests
│           └── server.ts           # HTTP server & graceful shutdown
├── packages/
│   ├── database/                   # Shared Prisma schema, client & DB helpers
│   │   ├── prisma/
│   │   │   └── schema.prisma
│   │   ├── prisma.config.ts
│   │   └── src/
│   │       └── index.ts
│   └── config/                     # Shared TypeScript & ESLint configs
│       ├── eslint/
│       └── tsconfig/
├── docs/
│   ├── architecture/
│   │   └── overview.md
│   └── development/
│       ├── CONTRIBUTING.md
│       └── DEPLOYMENT.md
├── .github/
│   └── workflows/
│       └── ci.yml
├── docker-compose.yml
├── pnpm-workspace.yaml
├── package.json
├── .env.example
├── .prettierrc
├── .prettierignore
└── .gitignore
```

---

## Prerequisites

- **Node.js:** `>= 22.0.0` (Node 24 LTS recommended)
- **pnpm:** `>= 10.0.0` (Corepack: `corepack enable`)
- **Docker & Docker Compose:** Required to run PostgreSQL locally

---

## Local Setup

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Configure Environment Variables

Copy the template `.env.example` to `.env` at the repository root:

```bash
cp .env.example .env
```

Review `.env` — the defaults match `docker-compose.yml` for local development.

| Variable              | Used By                         | Scope                 | Description                             |
| --------------------- | ------------------------------- | --------------------- | --------------------------------------- |
| `POSTGRES_USER`       | Docker Compose                  | Local DB              | PostgreSQL username                     |
| `POSTGRES_PASSWORD`   | Docker Compose                  | Local DB              | PostgreSQL password                     |
| `POSTGRES_DB`         | Docker Compose                  | Local DB              | PostgreSQL database name                |
| `POSTGRES_PORT`       | Docker Compose                  | Local DB              | Host port mapped to Postgres `5432`     |
| `DATABASE_URL`        | `apps/api`, `packages/database` | Private (Server only) | PostgreSQL connection string            |
| `NODE_ENV`            | `apps/api`                      | Server                | `development`, `test`, or `production`  |
| `PORT`                | `apps/api`                      | Server                | Express server port (default `4000`)    |
| `LOG_LEVEL`           | `apps/api`                      | Server                | `debug`, `info`, `warn`, or `error`     |
| `WEB_URL`             | `apps/api`                      | Server                | Allowed CORS origin(s), comma-separated |
| `NEXT_PUBLIC_API_URL` | `apps/web`                      | Public (Browser)      | Base URL for the backend API            |

> **Security:** Never commit `.env` files or use `NEXT_PUBLIC_` for private credentials such as `DATABASE_URL`.

### 3. Start PostgreSQL

Start the PostgreSQL container in the background:

```bash
docker compose up -d
```

Check container health:

```bash
docker compose ps
```

### 4. Generate Prisma Client

```bash
pnpm db:generate
```

### 5. Run Frontend & Backend

Start both `apps/api` (`http://localhost:4000`) and `apps/web` (`http://localhost:3000`):

```bash
pnpm dev
```

Or run each service individually:

```bash
pnpm dev:api
pnpm dev:web
```

### 6. Verify Endpoints

- **Frontend:** Open `http://localhost:3000`
- **API Liveness:** `curl http://localhost:4000/api/health`
- **API Database Readiness:** `curl http://localhost:4000/api/health/ready`

---

## Available Scripts

| Command                  | Description                                                         |
| ------------------------ | ------------------------------------------------------------------- |
| `pnpm dev`               | Run `apps/api` and `apps/web` concurrently in watch mode            |
| `pnpm dev:web`           | Run Next.js frontend only (`http://localhost:3000`)                 |
| `pnpm dev:api`           | Run Express API only (`http://localhost:4000`)                      |
| `pnpm build`             | Build `@campus-os/database`, `@campus-os/api`, and `@campus-os/web` |
| `pnpm lint`              | Run ESLint across all workspace packages                            |
| `pnpm typecheck`         | Generate Prisma Client and run `tsc --noEmit` across all packages   |
| `pnpm format`            | Format all files with Prettier                                      |
| `pnpm format:check`      | Check formatting with Prettier                                      |
| `pnpm test`              | Run automated tests across workspace packages                       |
| `pnpm db:generate`       | Generate Prisma Client                                              |
| `pnpm db:migrate`        | Create and apply a development migration                            |
| `pnpm db:migrate:deploy` | Apply pending migrations in production/CI                           |
| `pnpm db:studio`         | Open Prisma Studio                                                  |

---

## Deployment

See [docs/development/DEPLOYMENT.md](docs/development/DEPLOYMENT.md) for production setup instructions targeting Vercel (`apps/web`), Render (`apps/api`), and Managed PostgreSQL (Neon).

---

## Additional Documentation

- [Architecture Overview](docs/architecture/overview.md)
- [Contributing Guide](docs/development/CONTRIBUTING.md)
- [Deployment Guide](docs/development/DEPLOYMENT.md)

---

## Troubleshooting

### `pnpm: command not found`

Enable Corepack so `pnpm` is available on your PATH:

```bash
corepack enable
```

### `GET /api/health/ready` returns `503 Service Unavailable`

1. Verify Docker is running and the PostgreSQL container is healthy:
   ```bash
   docker compose ps
   ```
2. Confirm `DATABASE_URL` in `.env` matches `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, and `POSTGRES_PORT`.

### `Invalid backend environment configuration` on API startup

Ensure `.env` exists at the repository root (copied from `.env.example`) and includes valid `WEB_URL` and `DATABASE_URL` values.

### TypeScript errors importing `@campus-os/database`

Generate the Prisma Client and build the database package:

```bash
pnpm --filter @campus-os/database build
```
