# CampusOS Payment Modes, Demo Simulation & Cashfree Easy Split Guide

CampusOS separates payment execution into **three strictly guarded modes**:

1. **Local Mock / Demo Mode (`PAYMENT_MODE=mock`) — Default in local development & tests:**
   - Zero outbound calls to Cashfree; runs deterministically against PostgreSQL (`paymentMode = MOCK`, `provider = MOCK`).
   - Supports full simulation of vendor onboarding outcomes (`ACTIVE`, `PENDING`, `ACTION_REQUIRED`, `BLOCKED`), checkout outcomes (`PAYMENT_SUCCESS`, `PAYMENT_PENDING`, `PAYMENT_FAILED`), split settlements (`SETTLEMENT_INITIATED`, `SETTLEMENT_SUCCESS`, `SETTLEMENT_FAILED`), and refunds (`REFUND_INITIATED`, `REFUND_SUCCESS`, `REFUND_FAILED`).
   - Automatically **blocked at backend startup** if `NODE_ENV=production` (`env.ts` validation error) and **blocked on any `CASHFREE_SANDBOX` order**.
2. **Cashfree Sandbox Mode (`PAYMENT_MODE=sandbox`, `CASHFREE_ENV=sandbox`):**
   - Uses `cashfree-pg` (`CFEnvironment.SANDBOX`) and `https://sandbox.cashfree.com/pg` only.
   - Requires `CASHFREE_CLIENT_ID` (`TEST...`) and `CASHFREE_CLIENT_SECRET` (`cfsk_ma_test_...`) in backend environment variables.
   - Never mixes `CASHFREE_SANDBOX` payment orders or vendors with `MOCK` records.
3. **Future Live Mode (`PAYMENT_MODE=live`) — Permanently Blocked in Current Build:**
   - `PAYMENT_MODE=live` fails backend startup validation until CampusOS completes:
     - Business & marketplace underwriting with Cashfree.
     - Written Cashfree confirmation of Easy Split activation and settlement hold/release limits.
     - Individual student vendor KYC tier eligibility verification.
     - Compliance & RBI Payment Aggregator/escrow review.
     - Secure production secret injection (`NODE_ENV=production`, HTTPS webhook verification).

---

## Cashfree Easy Split Capability Assessment

| Capability                                                         | Status in Current Repo                                                                   | Verification & Limitations                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Sandbox credentials configured locally                             | **Unconfigured in `.env`**                                                               | `.env` currently has `CASHFREE_CLIENT_ID` / `CASHFREE_CLIENT_SECRET` unset; live HTTP calls against `sandbox.cashfree.com` cannot execute in this environment without credentials.                                                                           |
| Vendor onboarding (`PGESCreateVendors` / `PGESUpdateVendors`)      | **Verified via SDK contract & mocked test gateway; live remote Sandbox UNVERIFIED here** | Payload uses `account_type: "Individual"`, `pan`, `upi` or `bank`, `schedule_option`. Individual student vendor approval/KYC rules depend on live Cashfree marketplace activation.                                                                           |
| UPI & Bank vendor payout fields                                    | **Implemented & schema-validated**                                                       | Validates Indian mobile (`^[6-9]\d{9}$`), UPI VPA, 9–18 digit account number + IFSC (`bankAccountLast4` stored locally).                                                                                                                                     |
| Order creation & hosted checkout (`PGCreateOrder` + `cashfree-js`) | **Implemented & SDK-tested (`mode: "sandbox"`)**                                         | `grossAmountPaise`, `platformFeePaise`, `makerSharePaise` stored in integer paise (`500` bps = 5% default). Live remote checkout page requires Sandbox credentials.                                                                                          |
| Server-side verification & signed webhooks                         | **Verified end-to-end against real Express + HMAC-SHA256 + Neon DB**                     | `POST /api/webhooks/cashfree` checks `x-webhook-signature` + `x-webhook-timestamp` on unmodified raw JSON, tracks duplicates (`CashfreeWebhookEvent`), and ignores forged signatures (`401`).                                                                |
| Split timing & hold-until-client-approval                          | **Implemented (`Split After Payment`) with explicit limitation**                         | Uses `PGOrderSplitAfterPayment` (`splitAtOrderCreation=false`) after payment verification; **Easy Split does NOT guarantee indefinite escrow** (Cashfree default split/settlement windows and deferred caps apply and require live activation/confirmation). |
| Dispute settlement pause & resolution                              | **Verified in CampusOS backend/DB**                                                      | Raising a `Dispute` locks `JobAgreement.paymentState = DISPUTED` and blocks split/settlement endpoints (`409 JOB_DISPUTED`). Admin resolution updates DB/audit trail without falsely triggering real payouts.                                                |
| Settlement reversal / post-settlement refunds                      | **Implemented with ledger warning; Cashfree recovery UNVERIFIED live**                   | Refunds check `grossAmountPaise - activeCommittedRefundPaise` under `FOR UPDATE` row lock; refunds after `SETTLED` require platform balance/recovery per Cashfree policy.                                                                                    |

---

## Environment Variables (Backend Only)

Keep secrets exclusively in backend environment variables (`.env` locally). Never expose `CASHFREE_CLIENT_SECRET` or `CASHFREE_WEBHOOK_SECRET` via `NEXT_PUBLIC_`.

| Variable                    | Local Mock Default                | Sandbox / Staging                  | Notes                                                                          |
| --------------------------- | --------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------ |
| `PAYMENT_MODE`              | `mock`                            | `sandbox`                          | `live` is permanently rejected; `mock` is rejected when `NODE_ENV=production`. |
| `CASHFREE_ENV`              | `sandbox`                         | `sandbox`                          | Locked to `"sandbox"`.                                                         |
| `CASHFREE_SANDBOX_BASE_URL` | `https://sandbox.cashfree.com/pg` | `https://sandbox.cashfree.com/pg`  | Locked to Cashfree Sandbox base URL.                                           |
| `CASHFREE_API_VERSION`      | `2025-01-01`                      | `2025-01-01`                       | `x-api-version` header.                                                        |
| `CASHFREE_PLATFORM_FEE_BPS` | `500`                             | `500`                              | 5% fee calculated in integer paise.                                            |
| `CASHFREE_CLIENT_ID`        | Optional                          | `TEST...` (Required for API calls) | Cashfree Test Mode API Client ID.                                              |
| `CASHFREE_CLIENT_SECRET`    | Optional                          | `cfsk_ma_test_...` (Paired)        | Cashfree Test Mode API Secret.                                                 |
| `CASHFREE_WEBHOOK_SECRET`   | Optional                          | Optional override                  | Defaults to `CASHFREE_CLIENT_SECRET`.                                          |

---

## Admin Console & Promoting a Platform Administrator

1. Register and verify the intended admin student account via normal email OTP signup (`/signup` -> `/verify-email`).
2. Promote that verified user cleanly via CLI or seed env var (no hardcoded admin passwords):
   ```bash
   pnpm --filter @campus-os/database exec tsx src/promote-admin.ts admin@college.edu
   ```
   Or set `SEED_ADMIN_EMAIL=admin@college.edu` before `pnpm db:seed`.
3. Sign in and visit `/admin` (protected server-side and across all `/api/admin/platform/*` endpoints by `requirePlatformAdmin`).

---

## Local Demo & Sandbox Testing Walkthrough

- **Demo Mode (`PAYMENT_MODE=mock`):**
  1. Open `/earnings` as Maker, pick any simulated onboarding outcome (`ACTIVE`, `PENDING`, `ACTION_REQUIRED`, `REJECTED`), and save.
  2. Open `/jobs/<id>/pay` as Client, click **Create DEMO Order**, then run **Simulate Payment Success / Pending / Failure**, **Demo Settle Maker**, or **Issue Refund** cleanly.
  3. Sign in as Admin (`/admin`) to inspect separated `MOCK` vs `CASHFREE_SANDBOX` metrics, webhook duplicate logs, `PaymentEvent` timelines, disputes, moderation reports, and CSV exports.
- **Sandbox Mode (`PAYMENT_MODE=sandbox`):**
  1. Add `PAYMENT_MODE=sandbox`, `CASHFREE_CLIENT_ID`, and `CASHFREE_CLIENT_SECRET` to `.env`.
  2. Expose port `4000` over HTTPS (e.g., `ngrok http 4000`) and set `API_PUBLIC_URL=https://<tunnel>.ngrok-free.app` so `notify_url` is attached on orders.
  3. Enable Easy Split in `/earnings` -> **Enable Easy Split (Sandbox)** (`POST /api/payments/sandbox/easy-split/enable`), register maker UPI/Bank (`testsuccess@gocash` / `HDFC0000001`), and complete hosted checkout at `/jobs/<id>/pay`.
