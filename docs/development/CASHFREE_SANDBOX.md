# Cashfree Payments & Easy Split (Sandbox Only)

CampusOS integrates Cashfree Payment Gateway and Easy Split **strictly in Sandbox mode** (`CASHFREE_ENV=sandbox`, `https://sandbox.cashfree.com/pg`). Production/live endpoints and live credentials are intentionally blocked in backend environment validation (`apps/api/src/config/env.ts`).

---

## Important Production & Compliance Caveats

> [!WARNING]
> **Do not treat Sandbox tests or settlement simulations as proof of production marketplace approval.**
>
> 1. **Marketplace & Easy Split Onboarding:** Enabling Easy Split via Cashfree's Sandbox simulation endpoint (`POST /pg/simulate/easy-split/enable`) does **not** guarantee Cashfree will approve CampusOS for live marketplace onboarding, split payouts, or KYC tier limits in production.
> 2. **Hold-Until-Client-Approval / Escrow Workflow:** Sandbox settlement simulation (`POST /pg/simulate/settlement/vendor`) and Split-After-Payment (`PGOrderSplitAfterPayment`) verify our API state machine and webhook plumbing only. They do **not** establish that Cashfree will permit holding client funds in an escrow-like pool until student assignment approval in live operations, nor do they substitute for RBI Payment Aggregator / nodal settlement compliance review.
> 3. **Scope Restrictions:** Live payments, maker deposits, and Buy & Sell transactions are explicitly disabled/excluded.

---

## 1. Environment Variables (Backend Only)

Keep all Cashfree secrets exclusively in backend environment variables (`.env` locally). Never expose `CASHFREE_CLIENT_SECRET` or `CASHFREE_WEBHOOK_SECRET` with `NEXT_PUBLIC_`.

| Variable                    | Value / Example                   | Required                         | Notes                                                                                  |
| --------------------------- | --------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------- |
| `CASHFREE_ENV`              | `sandbox`                         | Yes (default `sandbox`)          | Locked to literal `"sandbox"`.                                                         |
| `CASHFREE_SANDBOX_BASE_URL` | `https://sandbox.cashfree.com/pg` | Yes (default set)                | Locked to Cashfree Sandbox base URL.                                                   |
| `CASHFREE_API_VERSION`      | `2025-01-01`                      | Yes (default `2025-01-01`)       | `x-api-version` header sent to Cashfree.                                               |
| `CASHFREE_CLIENT_ID`        | `TEST...`                         | For live Sandbox calls           | Cashfree Sandbox App ID (`Merchant Dashboard -> Developers -> API Keys` in Test mode). |
| `CASHFREE_CLIENT_SECRET`    | `cfsk_ma_test_...`                | Paired with `CASHFREE_CLIENT_ID` | Cashfree Sandbox Secret Key.                                                           |
| `CASHFREE_WEBHOOK_SECRET`   | Optional override                 | Optional                         | Defaults to `CASHFREE_CLIENT_SECRET` if omitted. Used for HMAC-SHA256 verification.    |
| `CASHFREE_PLATFORM_FEE_BPS` | `500`                             | Yes (default `500`)              | Platform fee in basis points (`500` = 5.00%). All money math uses integer paise.       |

When `CASHFREE_CLIENT_ID` and `CASHFREE_CLIENT_SECRET` are omitted, the backend starts cleanly and `GET /api/payments/sandbox/status` reports Sandbox credentials as unconfigured without failing unrelated endpoints.

---

## 2. Obtaining Cashfree Sandbox Credentials & Enabling Easy Split

1. Sign in to the Cashfree Merchant Dashboard and toggle **Test Mode (Sandbox)**.
2. Go to **Developers -> API Keys** and generate your Sandbox `Client ID` (`TEST...`) and `Client Secret` (`cfsk_ma_test_...`).
3. Put both values into `.env` at the repository root and restart `pnpm dev`.
4. Ensure `API_PUBLIC_URL` uses HTTPS if you want `notify_url` attached on order creation (for local webhook testing, expose port `4000` via an HTTPS tunnel such as `ngrok http 4000` and set `API_PUBLIC_URL=https://<your-tunnel>.ngrok-free.app`).
5. Sign in to CampusOS as a verified student and open `/earnings` (or `/jobs/<id>/pay`), then click **Enable Sandbox Easy Split** (which calls `POST /api/payments/sandbox/easy-split/enable` -> Cashfree `POST /pg/simulate/easy-split/enable`) and check status (`GET /api/payments/sandbox/easy-split/status`).

---

## 3. End-to-End Sandbox Test Walkthrough

1. **Maker Payout Vendor Setup (`/earnings`):**
   - As the job provider (maker), configure payout details (`PUT /api/payments/vendor`) with either:
     - **UPI:** valid 10-digit Indian phone + UPI VPA (e.g. `testsuccess@gocash`), or
     - **Bank:** valid 10-digit Indian phone + bank account number (`9-18` digits) + 11-char IFSC (e.g. `HDFC0000001`).
   - Sync the vendor with Cashfree Sandbox (`POST /api/payments/vendor/sync` -> `PGESCreateVendors` / `PGESUpdateVendors`).
2. **Client Checkout (`/jobs/[id]/pay`):**
   - As the job requester (client), review the agreed amount, platform fee (`5%` at `500` bps), and maker share breakdown calculated in integer paise.
   - Choose whether to attach `order_splits` at order creation (`splitAtOrderCreation: true`) or hold for **Split After Payment** (`splitAtOrderCreation: false`, then `POST /api/payments/orders/:orderId/split` -> `PGOrderSplitAfterPayment` after payment confirmation and job completion).
   - Click **Pay Now** to create a Sandbox order (`POST /api/payments/jobs/:jobId/orders` -> `PGCreateOrder`) and launch `@cashfreepayments/cashfree-js` hosted checkout with `mode: "sandbox"`.
   - Never rely solely on frontend checkout return callbacks: the return flow and manual **Verify Payment** button call `POST /api/payments/orders/:orderId/verify`, which queries `PGOrderFetchPayments` on the backend before updating PostgreSQL.
3. **Webhooks (`POST /api/webhooks/cashfree`):**
   - Mounted in `apps/api/src/app.ts` with `express.raw({ type: "application/json", limit: "1mb" })` before `express.json()` and CSRF checks.
   - Verifies `x-webhook-timestamp` and `x-webhook-signature` via HMAC-SHA256 and `crypto.timingSafeEqual`, deduplicates events in `CashfreeWebhookEvent`, and processes payment, Easy Split settlement, and refund webhooks idempotently.
4. **Settlement Simulation & Recon:**
   - Trigger Split After Payment (`POST /api/payments/orders/:orderId/split`) when testing held/post-payment splits.
   - Refresh settlement status (`POST /api/payments/orders/:orderId/sync-split` -> `PGSplitOrderRecon`).
   - Simulate vendor settlement transitions in Sandbox (`POST /api/payments/orders/:orderId/simulate-settlement` with `INITIATED`, `SUCCESS`, or `FAILED` -> `POST /pg/simulate/settlement/vendor`).
5. **Test Refunds:**
   - Create a refund (`POST /api/payments/orders/:orderId/refunds` -> `PGOrderCreateRefund`) with optional `sandboxSimulationStatus` (`SUCCESS`, `FAILED`, `PENDING`, `ACTIVE`, mapped to `refund_note`).
   - Sync refund state via `POST /api/payments/orders/:orderId/refunds/:refundId/sync` (`PGOrderFetchRefund`).
