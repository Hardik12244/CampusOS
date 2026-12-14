# CampusOS

**One platform. Everything happening inside your college.**

CampusOS is a college-exclusive student platform. Phases 1, 2, and 3 establish the monorepo foundation, Neon PostgreSQL + Prisma 7 database layer, Argon2id cookie-based authentication, 6-digit OTP email verification, server-controlled college verification separation, avatar uploads, public student profiles, backend-enforced authorization, and the **Assignment Services Marketplace Foundation** (request creation, private attachment handling, multi-college-isolated discovery, editing, status lifecycle, and soft deletion).

---

## Technology Stack

- **Frontend (`apps/web`):** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Geist font, Lucide icons, ESLint
- **Backend (`apps/api`):** Node.js 24 LTS, Express 5, TypeScript, Zod 4, Argon2id (`@node-rs/argon2`), Helmet, CORS, rate limiting, Multer, S3 SDK
- **Database (`packages/database`):** PostgreSQL (Neon), Prisma 7 (`@prisma/client` + `@prisma/adapter-pg` + `pg`)
- **Tooling:** pnpm workspaces, Docker Compose (optional local DB), ESLint, Prettier, GitHub Actions

---

## Repository Structure

```text
CampusOS/
├── apps/
│   ├── web/                          # Next.js App Router frontend
│   │   └── src/
│   │       ├── app/                  # /, /signup, /login, /verify-email, /forgot-password,
│   │       │                         # /reset-password, /profile/[username],
│   │       │                         # /settings/profile, /settings/account, /assignments
│   │       ├── components/           # Shared UI design system, Navbar, marketplace & settings forms
│   │       └── lib/                  # Public env validation, API client, SSR auth helpers
│   └── api/                          # Express REST API
│       └── src/
│           ├── config/               # Zod environment validation
│           ├── middleware/           # Auth/permissions, CSRF, rate limits, logger, errors
│           ├── modules/              # auth, colleges, profiles, admin (routes/controllers/services/schemas)
│           ├── routes/               # /api/health, /api/health/ready & module router
│           ├── services/             # Email (dev / Resend) & Storage (local / S3) adapters
│           └── utils/                # Argon2id/SHA-256 crypto & structured logger
├── packages/
│   ├── database/                     # Prisma 7 schema, migrations, client singleton & seed
│   └── config/                       # Shared tsconfig & ESLint configs
├── docs/
│   ├── architecture/overview.md
│   └── development/{CONTRIBUTING,DEPLOYMENT}.md
└── .github/workflows/ci.yml
```

---

## Local Setup

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Configure Environment Variables

```bash
cp .env.example .env
```

Set `DATABASE_URL` in `.env` (pointing to your Neon PostgreSQL branch or local Docker PostgreSQL).

- **Local Development Email:** `EMAIL_PROVIDER=development` prints 6-digit OTP codes (`[DEV OTP] Email: <email> | OTP: <otp> | Expires in: <N> minutes`) and password reset URLs directly to the API server console (never returning OTPs in API responses or browser logs). For production (`NODE_ENV=production`), `EMAIL_PROVIDER=resend` and `RESEND_API_KEY` are required at startup.
- **Local Development Storage:** `STORAGE_PROVIDER=local` stores validated JPEG/PNG/WebP avatars in `apps/api/uploads/avatars` (served at `/uploads/avatars/...`) and private assignment attachments in `apps/api/uploads/assignments` (served exclusively through access-controlled API endpoints, never via static URLs). For production, configure `STORAGE_PROVIDER=s3`.
- **Attachment Limits:** `ATTACHMENT_MAX_BYTES` (default `5242880`, 5 MB) and `ATTACHMENT_MAX_COUNT` (default `5`) control assignment reference file uploads (PDF, JPEG, PNG, WebP).
- **Direct Handover & Accountability:** CampusOS does not process assignment payments or hold escrow. Agreed bids are settled directly via UPI or cash during in-person campus handover, verified by independent mutual confirmations, agreement amendments, evidence-backed disputes, warnings, no-show records, and admin oversight.
- **Launch Monetisation (Free Tier Active):** Plans (`Client Free Launch Plan`, future `₹5/request` tier, `Maker Free Launch Plan`, future configurable `Maker Weekly Membership`) and entitlements are modeled in PostgreSQL with paid checkout disabled during free launch.
- **Platform Admin Console (`/admin`):** Role-protected (`PLATFORM_ADMIN`) operations dashboard for KPIs, user moderation, job/listing oversight, disputes, warnings, no-show records, monetisation settings, and CSV exports. Promote a verified user via `pnpm --filter @campus-os/database exec tsx src/promote-admin.ts <email>`.

### 3. Apply Migrations & Seed Initial College

```bash
pnpm db:migrate:deploy
pnpm db:seed
```

`pnpm db:seed` creates/updates **Bhagwan Parshuram Institute of Technology (BPIT)** with no hardcoded or invented email domains. Confirmed institutional domains can be supplied via `SEED_BPIT_EMAIL_DOMAINS` or database records.

### 4. Start Frontend & Backend

```bash
pnpm dev
```

- **Frontend:** `http://localhost:3000`
- **API:** `http://localhost:4000`
- **API Health:** `http://localhost:4000/api/health` and `http://localhost:4000/api/health/ready`

---

## Available Scripts

| Command                  | Description                                                         |
| ------------------------ | ------------------------------------------------------------------- |
| `pnpm dev`               | Run `apps/api` and `apps/web` concurrently in watch mode            |
| `pnpm dev:web`           | Run Next.js frontend only (`http://localhost:3000`)                 |
| `pnpm dev:api`           | Run Express API only (`http://localhost:4000`)                      |
| `pnpm build`             | Build `@campus-os/database`, `@campus-os/api`, and `@campus-os/web` |
| `pnpm lint`              | Run ESLint across all workspace packages                            |
| `pnpm typecheck`         | Build DB types and run `tsc --noEmit` across all packages           |
| `pnpm format`            | Format all files with Prettier                                      |
| `pnpm format:check`      | Check formatting with Prettier                                      |
| `pnpm test`              | Run API unit and integration tests                                  |
| `pnpm db:generate`       | Generate Prisma Client                                              |
| `pnpm db:migrate`        | Create and apply a development Prisma migration                     |
| `pnpm db:migrate:deploy` | Apply pending migrations in production/CI                           |
| `pnpm db:seed`           | Seed initial college data (idempotent)                              |
| `pnpm db:studio`         | Open Prisma Studio                                                  |

---

## Additional Documentation

- [Architecture Overview](docs/architecture/overview.md)
- [Contributing Guide](docs/development/CONTRIBUTING.md)
- [Deployment Guide](docs/development/DEPLOYMENT.md)
