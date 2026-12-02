# Deployment Guide

CampusOS is designed so the frontend, backend API, and PostgreSQL database are **independently deployable** in production. Local `.env` files are never used in production; all secrets and configuration must be supplied via your hosting provider's environment settings.

## Production Architecture

- **Frontend (`apps/web`):** Vercel
- **Backend API (`apps/api`):** Render (or any Node.js >= 22 hosting platform)
- **Database:** Managed PostgreSQL (e.g., Neon, Supabase, or Render Postgres)

---

## 1. Managed PostgreSQL (Neon)

1. Create a new PostgreSQL project in [Neon](https://neon.tech/) (PostgreSQL 16 or 17).
2. Copy the pooled/direct connection string (`DATABASE_URL`, with `sslmode=require`).
3. Keep this connection string strictly in your backend hosting environment and CI/migration runner — **never** expose it to `apps/web` or `NEXT_PUBLIC_*`.

### Database Migration Procedure

Run migrations against the production database before or as part of backend deployment (using the production `DATABASE_URL`):

```bash
pnpm --filter @campus-os/database migrate:deploy
```

Or from the repository root:

```bash
pnpm db:migrate:deploy
```

---

## 2. Backend API (`apps/api` on Render)

Create a **Web Service** in Render connected to your GitHub repository:

- **Root Directory:** Leave empty (monorepo root) so pnpm workspaces resolve `@campus-os/database` and `@campus-os/config`.
- **Node Version:** 24 LTS (`>= 22.0.0`)
- **Build Command:**
  ```bash
  corepack enable && pnpm install --frozen-lockfile && pnpm --filter @campus-os/database build && pnpm --filter @campus-os/api build
  ```
- **Start Command:**
  ```bash
  pnpm --filter @campus-os/api start
  ```
- **Health Check Path:** `/api/health`

### Required Backend Environment Variables

| Variable       | Example / Value                    | Notes                                                            |
| -------------- | ---------------------------------- | ---------------------------------------------------------------- |
| `NODE_ENV`     | `production`                       | Disables local `.env` loading and switches to production logging |
| `PORT`         | `4000` (or Render-assigned `PORT`) | Render injects `PORT` automatically                              |
| `LOG_LEVEL`    | `info`                             | `debug`, `info`, `warn`, or `error`                              |
| `WEB_URL`      | `https://campusos.vercel.app`      | Comma-separated allowed CORS origins                             |
| `DATABASE_URL` | `postgresql://...?sslmode=require` | Managed PostgreSQL connection string                             |

Verify deployment after startup:

- `GET https://<your-api-domain>/api/health` -> `200 OK`
- `GET https://<your-api-domain>/api/health/ready` -> `200 OK` (`database: "connected"`)

---

## 3. Frontend Web (`apps/web` on Vercel)

Import the GitHub repository into [Vercel](https://vercel.com/):

- **Framework Preset:** Next.js
- **Root Directory:** `apps/web` (Vercel automatically detects pnpm workspaces when configured, or install from monorepo root)
- **Install Command (from repo root if overriding):** `pnpm install --frozen-lockfile`
- **Build Command:** `pnpm --filter @campus-os/web build` (or `next build` if Root Directory is `apps/web`)

### Required Frontend Environment Variables

| Variable              | Example / Value                    | Notes                                  |
| --------------------- | ---------------------------------- | -------------------------------------- |
| `NEXT_PUBLIC_API_URL` | `https://api.campusos.example.com` | Public URL of the deployed Express API |

Never add `DATABASE_URL` or backend secrets to Vercel unless future server-only features explicitly require them.
