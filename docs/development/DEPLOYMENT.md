# Deployment Guide

CampusOS is designed so the frontend, backend API, and PostgreSQL database are **independently deployable** in production. Local `.env` files are never used in production; all secrets and configuration must be supplied via your hosting provider's environment settings.

## Production Architecture

- **Frontend (`apps/web`):** Vercel
- **Backend API (`apps/api`):** Render (or any Node.js >= 22 hosting platform)
- **Database:** Managed PostgreSQL (Neon)
- **Transactional Email:** Resend (`EMAIL_PROVIDER=resend`)
- **Avatar Object Storage:** S3-compatible object storage such as Cloudflare R2, AWS S3, or Supabase Storage (`STORAGE_PROVIDER=s3`)

---

## 1. Managed PostgreSQL (Neon)

1. Provision PostgreSQL on [Neon](https://neon.tech/).
2. Copy the connection string (`DATABASE_URL`, with `sslmode=verify-full` or `sslmode=require`).
3. Apply migrations and seed initial colleges before or during release:

```bash
pnpm db:migrate:deploy
pnpm db:seed
```

> Never run `prisma db push` or reset/drop migrations against production Neon databases.

---

## 2. Transactional Email (Resend)

Configure a verified sending domain in [Resend](https://resend.com/) and set:

- `EMAIL_PROVIDER=resend`
- `EMAIL_FROM=CampusOS <no-reply@yourdomain.com>`
- `RESEND_API_KEY=re_...`

---

## 3. Avatar Storage (S3 / Cloudflare R2)

Local filesystem uploads are blocked in production by default. Configure an S3-compatible bucket with public read access (or CDN domain) and set:

- `STORAGE_PROVIDER=s3`
- `ATTACHMENT_MAX_BYTES=5242880` (optional override, default 5 MB)
- `ATTACHMENT_MAX_COUNT=5` (optional override, default 5 files)
- `S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com` (omit for standard AWS S3)
- `S3_REGION=auto` (or AWS region such as `ap-south-1`)
- `S3_BUCKET=campusos-avatars`
- `S3_ACCESS_KEY_ID=...`
- `S3_SECRET_ACCESS_KEY=...`
- `S3_PUBLIC_BASE_URL=https://cdn.campusos.example.com`

---

## 4. Backend API (`apps/api` on Render)

Create a **Web Service** in Render connected to your GitHub repository:

- **Root Directory:** Leave empty (monorepo root)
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

| Variable                                                                                       | Example / Value                        | Notes                                                                                |
| ---------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------ |
| `NODE_ENV`                                                                                     | `production`                           | Enables `Secure` cookies and disables `.env` file loading                            |
| `PORT`                                                                                         | `4000`                                 | Or platform-injected `PORT`                                                          |
| `LOG_LEVEL`                                                                                    | `info`                                 | `debug`, `info`, `warn`, or `error`                                                  |
| `WEB_URL`                                                                                      | `https://campusos.vercel.app`          | Comma-separated allowed CORS/CSRF origins                                            |
| `APP_URL`                                                                                      | `https://campusos.vercel.app`          | Base URL for verification & password reset links                                     |
| `API_PUBLIC_URL`                                                                               | `https://api.campusos.example.com`     | Public API URL                                                                       |
| `COOKIE_SAME_SITE`                                                                             | `none`                                 | Use `none` when Vercel and Render sit on separate root domains; `lax` if same domain |
| `DATABASE_URL`                                                                                 | `postgresql://...?sslmode=verify-full` | Neon PostgreSQL connection string                                                    |
| `EMAIL_PROVIDER`                                                                               | `resend`                               | Required in production (`development` fails at startup)                              |
| `EMAIL_FROM`                                                                                   | `CampusOS <no-reply@yourdomain.com>`   | Verified sender address                                                              |
| `RESEND_API_KEY`                                                                               | `re_...`                               | Resend secret key (required in production)                                           |
| `OTP_TTL_MINUTES` / `OTP_RESEND_COOLDOWN_SECONDS` / `OTP_MAX_ATTEMPTS`                         | `10` / `60` / `5`                      | Optional OTP expiry, resend cooldown, and brute-force attempt limit overrides        |
| `DEFAULT_PILOT_COLLEGE_SLUG`                                                                   | `bpit`                                 | Default server-assigned college slug when email domain is unconfigured               |
| `PAYMENT_MODE`                                                                                 | `sandbox`                              | Defaults to `sandbox` in production (`mock` is blocked at startup; `live` blocked)   |
| `CASHFREE_ENV` / `CASHFREE_SANDBOX_BASE_URL` / `CASHFREE_API_VERSION`                          | `sandbox` / Sandbox URL / `2025-01-01` | Strict Sandbox-only payment endpoints (`CASHFREE_PLATFORM_FEE_BPS=500`)              |
| `CASHFREE_CLIENT_ID` / `CASHFREE_CLIENT_SECRET` / `CASHFREE_WEBHOOK_SECRET`                    | Sandbox API credentials                | Backend-only Cashfree Test Mode keys (never inject live keys before underwriting)    |
| `STORAGE_PROVIDER`                                                                             | `s3`                                   | Required in production                                                               |
| `S3_REGION` / `S3_BUCKET` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` / `S3_PUBLIC_BASE_URL` | Bucket config                          | S3-compatible avatar storage                                                         |

---

## 5. Frontend Web (`apps/web` on Vercel)

Import the GitHub repository into [Vercel](https://vercel.com/):

- **Framework Preset:** Next.js
- **Root Directory:** `apps/web`
- **Install Command (if overriding from root):** `pnpm install --frozen-lockfile`
- **Build Command:** `pnpm --filter @campus-os/web build`

### Required Frontend Environment Variables

| Variable              | Example / Value                    | Notes                                  |
| --------------------- | ---------------------------------- | -------------------------------------- |
| `NEXT_PUBLIC_API_URL` | `https://api.campusos.example.com` | Public URL of the deployed Express API |
