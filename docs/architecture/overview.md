# CampusOS — Architecture Overview (Phase 2)

CampusOS is organized as a **pnpm workspace monorepo** with strict separation between the Next.js frontend, Express REST API, shared PostgreSQL/Prisma package, and shared build/lint configuration.

## Workspace Packages

| Package               | Path                | Responsibility                                                                                                          |
| --------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `@campus-os/web`      | `apps/web`          | Next.js App Router UI, Geist typography, pastel startup design system, OTP auth, marketplace, profile & settings pages. |
| `@campus-os/api`      | `apps/api`          | Express 5 REST API, Argon2id auth, HttpOnly sessions, CSRF protection, rate limiting, email/storage adapters.           |
| `@campus-os/database` | `packages/database` | Prisma 7 schema, migrations, `pg` pool + `@prisma/adapter-pg` client, and college seed scripts.                         |
| `@campus-os/config`   | `packages/config`   | Shared strict `tsconfig` presets and shared ESLint 9 flat configuration.                                                |

## Component Interaction

```
Browser / Client
       │
       ▼  HTTPS + HttpOnly Cookie + X-CampusOS-Request: 1
┌─────────────────────────┐       REST / JSON       ┌──────────────────────────┐
│  @campus-os/web         │ ──────────────────────► │  @campus-os/api          │
│  Next.js App Router     │                         │  Express 5 + Zod + Helmet│
└─────────────────────────┘                         └──────────────────────────┘
                                                                 │
                                     ┌───────────────────────────┼───────────────────────────┐
                                     ▼                           ▼                           ▼
                         ┌────────────────────┐      ┌────────────────────┐      ┌────────────────────┐
                         │ @campus-os/database│      │   EmailService     │      │   StorageService   │
                         │ Prisma 7 + Neon PG │      │ Dev / Resend       │      │ Local / S3 (R2)    │
                         └────────────────────┘      └────────────────────┘      └────────────────────┘
```

## Phase 2 Security & Domain Boundaries

1. **Private account vs. public profile isolation:**
   - `User` stores authentication credentials (`email`, `passwordHash`, `emailVerifiedAt`, `accountStatus`, `platformRole`).
   - `Profile` stores public campus identity (`fullName`, `username`, `profileImageUrl`, `bio`, `course`, `branch`, `graduationYear`, `skills`, `interests`).
   - Public profile endpoints (`GET /api/profiles/:username`) never return private account fields, session records, or token hashes.

2. **Email verification vs. college verification:**
   - Email verification proves ownership of an email inbox (`User.emailVerifiedAt`).
   - College verification establishes campus membership (`CollegeMembership.verificationStatus`: `PENDING`, `VERIFIED`, `REJECTED`).
   - Selecting a college never auto-verifies membership. Automatic domain verification triggers only when an active `CollegeEmailDomain` is explicitly configured for that college and matches the user's verified email domain.

3. **Cookie-based session & CSRF architecture:**
   - Opaque random session tokens are generated with `crypto.randomBytes(32)` and stored exclusively as SHA-256 hashes in `sessions`.
   - Cookies are `HttpOnly`, `Secure` in production, and protected against CSRF via `Origin` verification, `Sec-Fetch-Site` rejection of `cross-site` calls, and the required `X-CampusOS-Request: 1` header.

4. **Backend-enforced authorization:**
   - Middleware enforces `requireAuth`, `requireVerifiedEmail`, `requireVerifiedCollege`, `requirePlatformAdmin`, and college-scoped `requireCollegeAdmin(collegeIdParam)`.
   - Client requests cannot set `role`, `platformRole`, or `verificationStatus`.

5. **Assignment Services Marketplace & Multi-College Isolation (Phase 3):**
   - `AssignmentRequest` and `AssignmentAttachment` are strictly scoped to the user's verified `CollegeMembership` (`resolveActiveVerifiedCollege`).
   - Students cannot browse, inspect, or download attachments for requests belonging to another college, and unverified members cannot access marketplace routes.
   - Public avatars (`/uploads/avatars/...`) remain separated from private assignment attachments (`assignments/...`), which are never exposed via static filesystem routes and are served exclusively through `GET /api/assignment-requests/:id/attachments/:attachmentId` after parent-request authorization.
