# Prowider — Lead Generation & Automatic Distribution System

**Company:** Book My Packers  
**Type:** Full Stack Developer Internship Technical Assessment

Prowider is a production-structured full-stack web application built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, **MongoDB Atlas**, **Mongoose**, and **Zod**. It handles customer enquiry intake, database-level duplicate prevention, transactional automatic lead distribution to exactly three distinct providers with persistent fair rotation, monthly quota protection, live polling dashboards, HMAC-verified subscription payment webhooks, and a server-authenticated admin testing panel.

---

## 1. Project Overview

Prowider routes relocation enquiries for **Book My Packers** across **3 services** and **8 service providers**:

| Service | Mandatory Provider(s) | Optional Pool (Fair Rotation) | Total Assigned |
| --- | --- | --- | --- |
| **Service 1** (`SERVICE_1`) | Provider 1 | Select 2 from Providers 2, 3, 4 | Exactly 3 |
| **Service 2** (`SERVICE_2`) | Provider 5 | Select 2 from Providers 6, 7, 8 | Exactly 3 |
| **Service 3** (`SERVICE_3`) | Providers 1 & 4 | Select 1 from Providers 2, 3, 5, 6, 7, 8 | Exactly 3 |

Key engineering guarantees:
- **Zero partial assignments:** Leads only allocate when all 3 distinct eligible providers pass availability and quota checks inside a MongoDB transaction.
- **Persistent rotation state:** Round-robin cursors are stored in the `AllocationState` MongoDB collection, surviving restarts and deployments.
- **Strict duplicate protection:** Compound unique indexes prevent duplicate `(mobileNumber, serviceCode)` leads and duplicate `(leadId, providerId)` assignments.
- **Concurrency safety:** MongoDB transactions (`snapshot` read concern, `majority` write concern) combined with atomic conditional `findOneAndUpdate` quota checks and bounded retries on `WriteConflict` / `TransientTransactionError`.
- **Webhook security & idempotency:** Subscriptions stay `PENDING` until an HMAC-SHA256 verified webhook succeeds. Duplicate `eventId` deliveries and duplicate events for an already-succeeded payment never reset quota twice.
- **Honest notifications:** Outbound email/notification delivery is never faked. When no notification webhook URL is configured, `NotificationLog` entries are recorded as `FAILED` while preserving the lead and assignments, with retry support.

---

## 2. Technology Stack

- **Framework:** Next.js 16 (App Router, Route Handlers)
- **UI:** React 19, TypeScript 6, Tailwind CSS 4, Lucide React
- **Database:** MongoDB Atlas (replica set required for multi-document transactions)
- **ODM:** Mongoose 9
- **Validation:** Zod 4
- **Utilities:** `bcryptjs`, `dotenv`, `tsx`

---

## 3. Installation Instructions

```bash
# 1. Install dependencies
npm install

# 2. Create environment file from example
cp .env.example .env.local   # On Windows PowerShell: Copy-Item .env.example .env.local

# 3. Fill in MONGODB_URI, ADMIN_SECRET, and WEBHOOK_SECRET in .env.local

# 4. Seed initial services (3) and providers (8)
npm run seed

# 5. Start development server
npm run dev
```

Useful npm scripts:
- `npm run dev` — start Next.js development server at `http://localhost:3000`
- `npm run build` — build production bundle
- `npm run start` — run production server
- `npm run seed` — run idempotent database seed script
- `npm run typecheck` — run TypeScript compiler check (`tsc --noEmit`)
- `npm run lint` — run ESLint checks

---

## 4. Environment Variables

Defined in [`.env.example`](.env.example):

```env
MONGODB_URI=
ADMIN_SECRET=
WEBHOOK_SECRET=
```

Optional environment variables for live lead notifications:
```env
# Primary channel: Resend email delivery
RESEND_API_KEY=
EMAIL_FROM=            # Optional; defaults to "Prowider <onboarding@resend.dev>"
EMAIL_TEST_TO=         # Optional; overrides recipient during localhost Resend test mode
ADMIN_NOTIFICATION_EMAIL=  # Receives exactly one admin summary email per allocated lead

# Alternative channel: outbound HTTP POST webhook (used if RESEND_API_KEY is unset)
NOTIFICATION_WEBHOOK_URL=

# Optional shared Resend rate-limiter tuning (defaults: 200ms ≈ 5 req/sec, 3 retries on HTTP 429)
RESEND_MIN_INTERVAL_MS=
RESEND_MAX_RETRIES=
```

### Resend Email Testing on Localhost & Test-Mode Restrictions

Prowider uses the official **Resend SDK** (`resend`) in [`src/services/notificationService.ts`](src/services/notificationService.ts).

1. **Test-mode restriction (`onboarding@resend.dev`):**
   - Without a verified custom domain in Resend, emails sent from `onboarding@resend.dev` are restricted by Resend to **only the email address registered on your Resend account**.
   - Attempting to send directly to the seeded RFC 2606 test addresses (`provider1.test@example.com` .. `provider8.test@example.com`) in test mode will cause Resend to return HTTP `403` — Prowider records that failure honestly in `NotificationLog` and does **not** mark it as `SENT`.
2. **How to test real email delivery on localhost:**
   - Ensure `RESEND_API_KEY` is set in `.env.local`.
   - Set `EMAIL_TEST_TO=<your-resend-account-email>` in `.env.local` (leave `EMAIL_FROM` empty to default to `Prowider <onboarding@resend.dev>`).
   - Run `npm run seed` so all 8 providers have their `email` field populated (existing providers without an email are safely backfilled).
   - Start the app with `npm run dev`.
   - Submit a lead at `/request-service` (or click **Generate 1 Test Lead** / **11. Retry Failed Notifications** in `/test-tools`).
   - Check your inbox for the email (it includes a amber **Development Test Redirect** banner showing the original intended provider email) and verify `NotificationLog` shows `status: "SENT"`, `channel: "EMAIL"`, and a real `externalMessageId`.
3. **Production sending:**
   - Verify your sending domain in Resend, set `EMAIL_FROM="Book My Packers <leads@yourdomain.com>"`, remove `EMAIL_TEST_TO`, and replace the seeded `provider*.test@example.com` addresses with real provider email addresses in MongoDB.

> **Security:** Never commit `.env` or `.env.local`, and never prefix secrets with `NEXT_PUBLIC_`. All secrets remain strictly server-side.

---

## 5. MongoDB Atlas Setup

1. Create a free M0 cluster (or higher) on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with read/write access.
3. Whitelist your IP address in Network Access (or `0.0.0.0/0` for assessment testing).
4. Copy the SRV connection string (`mongodb+srv://...`) into `MONGODB_URI` inside `.env.local`.
5. **Important:** MongoDB Atlas clusters are replica sets by default, which is required for multi-document ACID transactions. Standalone local `mongod` instances without replica set configuration will return a clear `503 REPLICA_SET_REQUIRED` error.

---

## 6. Database Seeding Instructions

Run:
```bash
npm run seed
```

The seed script ([`src/scripts/seed.ts`](src/scripts/seed.ts)) calls `runSeed()` ([`src/services/seedService.ts`](src/services/seedService.ts)), which:
- Ensures all unique and query indexes are created.
- Upserts **exactly 3 services**: `SERVICE_1`, `SERVICE_2`, `SERVICE_3`.
- Upserts **exactly 8 providers**:
  - Providers 1–4: `SERVICE_1` and `SERVICE_3` (monthly quota `10`, active `true`, initial leads `0`)
  - Providers 5–8: `SERVICE_2` and `SERVICE_3` (monthly quota `10`, active `true`, initial leads `0`)
- Upserts **3 `AllocationState` documents** for persistent optional-provider rotation.
- Is completely **idempotent**: running it multiple times will not duplicate services, providers, or reset existing rotation cursors/lead counts.

You can also trigger the seed from the authenticated `/test-tools` panel via **Run Seed**.

---

## 7. API Documentation

### Public Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/services` | Returns active services from MongoDB. |
| `POST` | `/api/leads` | Validates enquiry with Zod, enforces `(mobileNumber, serviceCode)` uniqueness (`409` on duplicate), persists lead, and immediately triggers transactional distribution. |
| `GET` | `/api/dashboard` | Returns live provider stats, persistent rotation states, summary counts, and filtered/searchable/paginated leads. Query params: `search`, `serviceCode`, `status`, `providerNumber`, `page`, `limit`. |
| `POST` | `/api/subscribe` | Creates a `PENDING` payment with unique `paymentReference`. Does **not** activate subscription or reset quota. |
| `POST` | `/api/webhook/payment-success` | Verifies raw-body HMAC-SHA256 signature (`x-webhook-signature` header using `WEBHOOK_SECRET`), deduplicates by `eventId`, logs `PaymentEvent`, handles `payment.failed`, and on verified `payment.succeeded` activates subscription & resets quota to `10`. |

### Admin Endpoints (Protected by `ADMIN_SECRET`)

Authenticate via `POST /api/admin/auth` (sets `HttpOnly` signed cookie) or send header `x-admin-secret: <ADMIN_SECRET>`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/admin/auth` | Returns authentication status & server env configuration flags (never reveals secrets). |
| `POST` | `/api/admin/auth` | Verifies `ADMIN_SECRET` using timing-safe comparison and issues signed `HttpOnly` cookie. |
| `DELETE` | `/api/admin/auth` | Clears admin session cookie. |
| `GET` | `/api/admin/overview` | Returns provider quotas, pending queue, failed notifications, recent payments, and recent webhook events. |
| `POST` | `/api/admin/seed` | Executes idempotent database seed. |
| `POST` | `/api/admin/leads/generate` | Generates `1`, `10`, or `20` test leads (supports `concurrent: true` via `Promise.all`). |
| `POST` | `/api/admin/providers/toggle` | Updates provider `active` status or `monthlyLeadsReceived` for testing edge cases. |
| `POST` | `/api/admin/allocations/retry` | Retries all `PENDING` leads sequentially and returns detailed outcomes. |
| `POST` | `/api/admin/notifications/retry` | Retries `FAILED`/`PENDING` notifications without creating duplicate assignments. |
| `POST` | `/api/admin/payments/simulate` | Signs webhook payloads server-side with `WEBHOOK_SECRET` (or intentionally invalid signature) and runs them through the production verification & processing handler. |

---

## 8. Database Schema Explanation

All models live in [`src/models/`](src/models):

1. **Service** (`services`): `name`, `code` (unique), `description`, `active`.
2. **Provider** (`providers`): `name`, `providerNumber` (unique), `servicesOffered[]`, `active`, `monthlyQuota` (default `10`), `monthlyLeadsReceived` (default `0`), `currentQuotaMonth` (`YYYY-MM`), `subscriptionStatus`.
3. **Lead** (`leads`): `customerName`, `mobileNumber` (normalized 10-digit Indian number), `city`, `serviceCode`, `description`, `allocationStatus` (`PENDING` | `ALLOCATED`), `pendingReason`, `allocatedAt`, `allocationAttempts`.
   - Unique compound index: `{ mobileNumber: 1, serviceCode: 1 }`
   - Query indexes: `{ allocationStatus: 1, createdAt: -1 }`, `{ serviceCode: 1, createdAt: -1 }`, `{ createdAt: -1 }`
4. **LeadAssignment** (`leadassignments`): `leadId`, `providerId`, `isMandatory`, `assignedAt`, `notificationStatus`.
   - Unique compound index: `{ leadId: 1, providerId: 1 }`
   - Query indexes: `{ providerId: 1, assignedAt: -1 }`, `{ leadId: 1 }`, `{ assignedAt: -1 }`
5. **Payment** (`payments`): `providerId`, `amount`, `currency`, `status` (`PENDING` | `SUCCEEDED` | `FAILED`), `paymentReference` (unique), `planName`, `failureReason`, `activatedAt`.
6. **PaymentEvent** (`paymentevents`): `eventId` (unique), `paymentId`, `eventType`, `processingStatus` (`PROCESSED` | `IGNORED` | `FAILED`), `signatureValid`, `payloadHash`, `errorMessage`.
7. **NotificationLog** (`notificationlogs`): `leadId`, `providerId`, `assignmentId`, `channel`, `status` (`PENDING` | `SENT` | `FAILED`), `errorMessage`, `retryCount`, `lastAttemptAt`.
   - Unique compound index: `{ leadId: 1, providerId: 1 }`
8. **AllocationState** (`allocationstates`): `key` (unique), `cursor`, `lastAssignedProviderNumbers[]`, `totalAllocations`, `lastAllocatedAt`.

---

## 9. Lead Distribution Algorithm

Implemented in [`src/services/distributionService.ts`](src/services/distributionService.ts):

1. Open a MongoDB transaction (`runInTransaction`) with `snapshot` read concern and `majority` write concern.
2. Check idempotency: if the lead is already `ALLOCATED`, return its existing assignments.
3. Load all providers in the service's rule pool and roll over `monthlyLeadsReceived` to `0` if `currentQuotaMonth !== currentMonth`.
4. **Validate mandatory providers strictly:** If any mandatory provider is missing, inactive, doesn't offer the service, or has exhausted its quota, record the exact reason on the lead (`allocationStatus = 'PENDING'`), commit zero assignments, and return.
5. **Read persistent cursor** from `AllocationState` in MongoDB.
6. **Circularly scan the optional pool** starting at `cursor % pool.length` to select the exact required count (`2` for Services 1 & 2, `1` for Service 3) of distinct eligible providers. If insufficient eligible optional providers exist, keep the lead `PENDING` with the exact reason and commit zero assignments.
7. Verify `selected.length === 3` and `distinctIds.size === 3`.
8. For each of the 3 providers, execute atomic `Provider.findOneAndUpdate` guarded by:
   ```ts
   { _id: provider._id, active: true, $expr: { $lt: ["$monthlyLeadsReceived", "$monthlyQuota"] } }
   ```
   and `$inc: { monthlyLeadsReceived: 1 }`. If any update returns `null`, throw inside the transaction to roll back everything cleanly.
9. Create the 3 `LeadAssignment` documents, update `AllocationState.cursor` to `(lastPickedPoolIndex + 1) % poolLength`, and mark the lead `ALLOCATED`.
10. Commit the transaction.
11. Dispatch notifications **after** commit so notification failures never roll back leads or assignments.

---

## 10. Quota Management

- Every provider starts with `monthlyQuota: 10` and `monthlyLeadsReceived: 0`.
- `remainingQuota` is computed dynamically as `Math.max(0, monthlyQuota - monthlyLeadsReceived)`.
- When the UTC calendar month (`YYYY-MM`) advances, the distribution engine atomically resets `monthlyLeadsReceived` to `0` and updates `currentQuotaMonth`.
- Verified `payment.succeeded` webhooks reactivate a provider and reset `monthlyQuota = 10` and `monthlyLeadsReceived = 0`.

---

## 11. Concurrency Handling

Under simultaneous requests (e.g., testing 10 or 20 concurrent leads in `/test-tools`):
- Concurrent transactions touching the same mandatory provider or `AllocationState` document trigger MongoDB `WriteConflict` / `TransientTransactionError`.
- `runInTransaction` catches these transient errors, aborts cleanly, backs off with exponential delay + random jitter, and retries up to 18 times.
- Atomic conditional `$lt: ["$monthlyLeadsReceived", "$monthlyQuota"]` ensures no provider can ever exceed 10 leads/month even under extreme concurrency.
- Unique compound indexes act as a final database-level backstop against duplicate leads, duplicate assignments, and duplicate webhook events.

---

## 12. Webhook Security

- `POST /api/webhook/payment-success` reads the raw request body (`request.text()`) prior to JSON parsing.
- Computes `HMAC-SHA256(rawBody, WEBHOOK_SECRET)` and compares with header `x-webhook-signature` (supports raw hex or `sha256=<hex>`) using `crypto.timingSafeEqual`.
- Missing or invalid signatures return `401 Unauthorized` immediately with zero database mutations.
- Duplicate `eventId` deliveries are blocked by both an in-transaction lookup and a unique database index on `PaymentEvent.eventId`.
- As an additional safeguard, if a brand-new `eventId` arrives for a payment already marked `SUCCEEDED`, it is recorded as `IGNORED` and quota is not reset again.

---

## 13. Testing Instructions

1. Ensure `.env.local` has valid `MONGODB_URI`, `ADMIN_SECRET`, and `WEBHOOK_SECRET`.
2. Run `npm run seed` and verify `totalServices: 3` and `totalProviders: 8`.
3. Open `/request-service` and submit an enquiry:
   - Try invalid Indian mobile numbers (should reject).
   - Submit the same mobile + same service twice (second must fail with `409`).
   - Submit the same mobile + a different service (must succeed).
4. Open `/dashboard`:
   - Confirm all 8 provider cards show accurate quotas, services, and progress bars.
   - Leave it open while submitting a lead in another tab — verify automatic 4-second polling updates counts and tables without manual refresh.
   - Test search, service filter, status filter, provider card click filter, and pagination.
5. Open `/test-tools` and sign in with `ADMIN_SECRET`:
   - Generate 1 lead, 10 concurrent leads, and 20 concurrent leads.
   - Verify no provider exceeds 10 leads/month and excess leads move to Pending Allocation with exact reasons.
   - Deactivate Provider 1, submit a Service 1 lead, verify it stays `PENDING` (no partial assignment), reactivate Provider 1, and click **Retry Pending Allocations**.
   - Test **Simulate Failed Payment**, **Simulate Successful Payment**, **Trigger Duplicate Webhook Event**, and **Test Invalid Webhook Signature**.
   - Click **Retry Failed Notifications** and verify lead assignments are never duplicated.

### Manual `curl` Example for Webhook Testing

```bash
# Replace values with your own secrets and paymentReference from POST /api/subscribe
curl -X POST http://localhost:3000/api/webhook/payment-success \
  -H "Content-Type: application/json" \
  -H "x-webhook-signature: <hmac-sha256-hex>" \
  -d '{"eventId":"evt_test_001","eventType":"payment.succeeded","paymentReference":"PAY-..."}'
```

---

## 14. Deployment Instructions

1. Push your repository to GitHub (never commit `.env` / `.env.local`).
2. Import the project into **Vercel** (recommended for Next.js App Router).
3. Configure environment variables in Vercel Project Settings:
   - `MONGODB_URI`
   - `ADMIN_SECRET`
   - `WEBHOOK_SECRET`
   - `NOTIFICATION_WEBHOOK_URL` (optional)
4. Deploy and ensure MongoDB Atlas Network Access allows connections from your deployment environment.
5. Run `npm run seed` once against your production `MONGODB_URI` (or log into `/test-tools` and click **Run Seed**).
