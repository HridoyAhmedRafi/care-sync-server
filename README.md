# ⚙️ CareSync Server — Healthcare API & Appointment Platform

CareSync Server is the Express 5 REST API for CareSync, a healthcare appointment and provider-discovery platform. It powers Better Auth authentication, role-based access control, verified doctor and clinic discovery, slot and appointment management, Stripe Checkout payments with signed webhooks, prescriptions, reviews, analytics, ImgBB image uploads, support tickets, and the server-only AI Health Assistant.

The API is maintained separately from the [CareSync Client](https://github.com/HridoyAhmedRafi/care-sync-client). Data is stored in MongoDB using the **MongoDB Native Driver** (no Mongoose).

## 🌐 Live API

**URL:** [https://care-sync-server-iota.vercel.app](https://care-sync-server-iota.vercel.app)

**Health check:** `GET https://care-sync-server-iota.vercel.app/api/v1/health`

## 📦 Repositories

| Repository | Link |
| --- | --- |
| 🖥️ Client Repository | [https://github.com/HridoyAhmedRafi/care-sync-client](https://github.com/HridoyAhmedRafi/care-sync-client) |
| ⚙️ Server Repository | [https://github.com/HridoyAhmedRafi/care-sync-server](https://github.com/HridoyAhmedRafi/care-sync-server) |

## 🔐 Demo Credentials

> The Demo Credentials section contains placeholders only. Replace the placeholders below with the actual demo account credentials before use; no credentials are generated or committed by default.

### Admin
- Email: `[Add Admin Email]`
- Password: `[Add Admin Password]`

### Operator
- Email: `[Add Operator Email]`
- Password: `[Add Operator Password]`

### Patient
- Email: `[Add Patient Email]`
- Password: `[Add Patient Password]`

## ✨ Features

### 🔐 Authentication & Accounts

- Better Auth with MongoDB adapter, email/password authentication, and optional Google OAuth.
- Signup password policy: at least 6 characters including one uppercase and one lowercase letter.
- Server-derived roles and approval state: Patient → `user` / approved; Doctor/Clinic → `operator` / pending admin approval.
- Short-lived JWTs (15 minutes) issued by the Better Auth JWT plugin and verified on API requests with `jose` via remote JWKS.
- Active-session validation and current-user lookup on every authenticated request.
- Self-service profile updates limited to name, image, optional bio, optional phone, and patient medical history; protected fields such as email, role, account type, and approval status cannot be changed through profile endpoints.

### 🏥 Provider Discovery & Management

- Public doctor and clinic directories with filtering, sorting, pagination, departments, locations, and detail views.
- Dynamic Featured Specialists endpoint returning up to the requested limit (default 6) of approved, active doctors: rated doctors first (`ratingAverage`, `ratingCount`, `experienceYears`, `createdAt`, `_id`), then unrated doctors by experience and recency.
- Department listing and admin CRUD.
- Operator provider-profile onboarding and submission for admin verification.
- Admin verification workflow: approve, reject, suspend, and reactivate providers.
- Public doctor availability and slot listings.

### 🗓️ Slots & Appointments

- Operator slot management: create single or bulk slots, update, delete, block, and unblock.
- Atomic slot booking using `findOneAndUpdate` so a slot cannot be double-booked.
- Patient appointment list, detail, booking with optional symptoms, and cancellation rules with slot release.
- Operator appointment queue with patient contact details, medical context, status transitions, and prescription issuance.
- Admin appointment oversight and detail views.
- Appointment status lifecycle: `pending`, `confirmed`, `in-progress`, `completed`, `cancelled`, `no-show`.

### 💳 Payments

- Stripe-hosted Checkout sessions for unpaid appointments with a 15-minute payment window.
- USD charge validation, fee-to-minor-unit conversion, and idempotent Checkout Session creation.
- Signed Stripe webhook processing with raw request body handling and event deduplication.
- Transaction records, patient payment history, HTML receipt downloads, and admin transaction audit.
- Payment expiry reconciliation on API requests/webhooks plus an in-process expiry worker for the local long-running server.

### 💊 Prescriptions, Reviews & Analytics

- Operators issue prescriptions for their appointments; patients view prescriptions and printable prescription details.
- Patients review completed appointments; ratings update provider rating summaries.
- Public doctor reviews plus admin review moderation and visibility control.
- Operator and admin analytics endpoints with date-range filters and revenue reporting.

### 🤖 AI Health Assistant

- Patient-only endpoint with Zod request validation, deterministic emergency pre-screening, server-side Gemini calls, strict response validation, sanitization, and verified department/doctor recommendations.
- In-memory per-user rate limiting and server-only API key handling.

### 📬 Support & Uploads

- Public support-ticket submission endpoint with validation and best-effort in-memory rate limiting.
- Authenticated image uploads through ImgBB with MIME/base64 validation and a 5 MiB image limit.
- Health endpoint reporting status, uptime, timestamp, and database connection state.

## 🧩 Module Overview

| Module | Responsibilities |
| --- | --- |
| `auth` | Auth providers list, current profile read/update |
| `user` | User records, session checks, profile validation helpers |
| `provider` | Public doctor/clinic discovery, featured specialists, provider profiles, admin verification |
| `department` | Public departments and admin department CRUD |
| `slot` | Public availability/slots and operator slot management |
| `appointment` | Patient booking/cancellation, operator queue/status, admin oversight, slot release |
| `payment` | Stripe Checkout, transactions, receipts, webhooks, expiry reconciliation, admin audit |
| `prescription` | Prescription issuance, patient listing/detail, print view |
| `review` | Completed-visit reviews, public doctor reviews, admin moderation |
| `analytics` | Operator and admin overview, doctor, and revenue analytics |
| `admin` | Operator approvals, user role management, admin console routes |
| `operator` | Operator application/verification status and dashboard access gate |
| `patient` | Patient private medical history |
| `ai` | AI Health Assistant controller, service, Gemini integration, safety, validation, rate limit |
| `support` | Public support ticket endpoint, validation, rate limit |
| `upload` | Authenticated ImgBB image upload and status |
| `routes/health.route.ts` | Unauthenticated health endpoint |

## 🔐 Authentication & Role-Based Authorization

- **Better Auth** is mounted at `/api/auth/*` before the JSON body parser and uses the MongoDB adapter (`@better-auth/mongo-adapter`).
- **Account creation** derives server-managed fields:
  - `accountType: "patient"` → `role: "user"`, `approvalStatus: "approved"`
  - `accountType: "doctor"` → `role: "operator"`, `approvalStatus: "pending"`
  - Generic Better Auth user updates strip `role`, `accountType`, and `approvalStatus` so clients cannot escalate privileges.
- **JWTs** are issued by the Better Auth JWT plugin with a 15-minute expiry, issuer and audience set to `BETTER_AUTH_URL`, and claims including `sid`, `email`, `name`, `role`, `accountType`, and `approvalStatus`.
- **API authentication** (`requireAuth`) reads `Authorization: Bearer <jwt>`, verifies it against the remote JWKS at `${BETTER_AUTH_URL}/api/auth/jwks`, checks that the session is still active, and reloads the user record.
- **Role checks** (`requireRole`) restrict routes by `user`, `operator`, or `admin`. `requireApprovedOperator` additionally requires `approvalStatus === "approved"` for operational operator routes; pending/rejected operators can still manage and submit their provider profile.
- **Admin safeguards** prevent admins from changing their own role and from demoting the last active admin. Demoting an operator revokes any provider profile they own so it cannot remain publicly visible.
- **Production cookies** use `httpOnly`, `secure`, and `sameSite: "lax"`. In production, Better Auth runs behind the client's same-origin `/api/auth/*` proxy, so `BETTER_AUTH_URL` is the public frontend origin matching an allowed `CLIENT_URL` origin.
- **CORS & trusted origins** use the exact allowlist parsed from comma-separated `CLIENT_URL` values (trailing slashes trimmed).

## 🩺 Appointment & Provider Management

- **Onboarding** — every operator account can create/update a provider profile and submit it for verification. Pending and rejected operators see application status only.
- **Approved operator tools** — provider dashboard, slot creation/bulk creation/editing/deletion/blocking/unblocking, appointment queue, patient contact details and medical context, appointment status transitions, prescriptions, and analytics.
- **Booking** — patients book an available slot; the server claims the slot atomically and records appointment details, status history, consultation fee, and payment state.
- **Cancellation** — eligible patient cancellations and system payment-expiry cancellations release the booked slot only when it still belongs to that appointment; past slots become blocked.
- **Reviews** — reviews can only be submitted for completed appointments. Provider rating aggregates are recalculated from visible reviews, and admins can hide or restore review visibility.
- **Discovery** — public endpoints expose only approved, active providers. Featured Specialists selection prioritizes rated doctors and falls back to unrated doctors when fewer than the requested limit are rated.

## 💳 Payment Integration & Stripe Webhook Workflow

1. **Checkout creation** — `POST /api/v1/payments/checkout` creates or resumes a Stripe Checkout Session for an unpaid appointment inside its payment window. A partial unique index allows only one active transaction per appointment, and Stripe session creation uses an idempotency key.
2. **Hosted Checkout** — the patient is redirected to Stripe. Success and cancel URLs default to the first `CLIENT_URL` origin plus `/payments/success` or `/payments/cancel`, with the Checkout Session ID appended; `STRIPE_SUCCESS_URL` and `STRIPE_CANCEL_URL` can override them.
3. **Webhook verification** — `POST /api/v1/payments/webhook` is mounted before `express.json()` with `express.raw()` so the Stripe signature is verified against the raw request body.
4. **Event deduplication** — processed Stripe event IDs are recorded in MongoDB. Duplicate deliveries return a success response without reprocessing. If processing fails, the event record is removed so Stripe can retry.
5. **Handled events** — `checkout.session.completed` (paid sessions), `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, and `payment_intent.payment_failed`.
6. **Expiry reconciliation** — unpaid appointments past their deadline are cancelled and their slots released. The local long-running server runs an expiry worker every 15 seconds; on Vercel, reconciliation runs on relevant API requests and webhooks because the worker is not started in the serverless function.
7. **Receipts & history** — patients can list transactions, inspect status, verify checkout sessions, and download receipts; admins can audit transactions with filters.

> [!NOTE]
> Online payments require `STRIPE_SECRET_KEY`; signed webhook processing additionally requires `STRIPE_WEBHOOK_SECRET`. Without Stripe configuration, payment endpoints return a safe configuration error.

## 🤖 AI Backend Functionality

- **Endpoint** — `POST /api/v1/ai/health-assistant`, authenticated and restricted to the `user` (patient) role.
- **Request validation** — Zod schemas limit messages to 2,000 characters, history to 6 messages, each history message to 1,000 characters, and total history to 4,000 characters; extra fields are rejected.
- **Emergency pre-screen** — deterministic pattern matching runs before any Gemini call. Likely emergencies return a fixed emergency reply with `isEmergency: true` and no recommendations.
- **Gemini integration** — `@google/genai` is called only from the server using `GEMINI_API_KEY` and `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). The model receives active department slugs/names and a strict safety system instruction.
- **Structured output validation** — model output is parsed against a strict schema (`reply`, `isEmergency`, up to 3 `recommendedDepartmentSlugs`). Invalid or malformed output returns a safe API error.
- **Verified recommendations** — recommended slugs are resolved only against active departments, and up to 6 approved, active doctors are loaded from the database for those departments. The AI never invents directory entries.
- **Safety & privacy** — plain-text sanitization strips control characters and HTML-like tags; replies are capped and rendered as text. Conversations are stateless and not stored. Requests time out after 25 seconds.
- **Rate limiting** — in-memory per-user sliding window of 10 requests per 5 minutes. On Vercel this limit is scoped to each function instance.

## 🗄️ MongoDB Native Driver Architecture

- **No Mongoose** — all data access uses the official `mongodb` package and typed collection helpers exposed by each module's `*.model.ts` file.
- **Connection lifecycle** — `src/config/database.ts` manages a single `MongoClient` and database instance, selects `DB_NAME`, and uses a 10-second server selection timeout.
- **Indexes** — `src/config/indexes.ts` runs idempotent `ensureIndexes()` on startup for uniqueness, ownership lookups, discovery filters/sorts, payment constraints, and Stripe event deduplication. Examples include unique provider slug and owner, unique slot per provider/date/start, unique appointment/transaction codes, one active transaction per appointment, unique checkout session IDs, and appointment payment-deadline indexes.
- **Local runtime** — `src/server.ts` connects to MongoDB, ensures indexes, creates Better Auth, starts the HTTP listener, starts the 15-second payment-expiry worker, and shuts down gracefully on `SIGINT`/`SIGTERM`.
- **Vercel runtime** — `src/index.ts` exports an Express app without `app.listen()`. The first request in a warm function instance connects to MongoDB, ensures indexes, and creates Better Auth once; the initialized application is reused for subsequent requests.
- **Data collections** — users and Better Auth collections, departments, providers, slots, appointments, transactions, Stripe events, prescriptions, reviews, and support tickets.

## 🛠️ Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime | Node.js 22 (CI) with ES modules |
| Framework | Express 5.3.0 |
| Language | TypeScript 7.0.2 |
| Database | MongoDB Native Driver 7.10.1 (MongoDB Atlas or local MongoDB) |
| Validation | Zod 4.6.7 |
| Authentication | Better Auth 1.7.30, `@better-auth/mongo-adapter`, `jose` 6.3.1 |
| Payments | Stripe SDK 23.4.0 (Checkout + signed webhooks) |
| AI | Google GenAI SDK (`@google/genai` 3.12.0) |
| Images | ImgBB API |
| Security & middleware | Helmet, CORS, custom auth/role/error middleware |
| Build & dev tooling | tsx 4.23.16, tsup 9.0.0, Node.js built-in test runner |
| Deployment | Vercel Node.js function (`vercel.json`) |

## 📋 Prerequisites

- Node.js 22 (the version used by the repository CI workflow)
- npm (the project uses `package-lock.json`)
- A reachable MongoDB instance (local MongoDB or MongoDB Atlas)
- Optional: Google OAuth credentials, ImgBB API key, Stripe keys/webhook secret, and a Google AI Studio Gemini API key

## 🚀 Local Setup

### 1. Clone the repositories

```bash
git clone https://github.com/HridoyAhmedRafi/care-sync-server.git
git clone https://github.com/HridoyAhmedRafi/care-sync-client.git
```

### 2. Install server dependencies

```bash
cd care-sync-server
npm ci
```

### 3. Create the environment file

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure at least:

- `MONGODB_URI` and `DB_NAME` for your MongoDB database
- `CLIENT_URL` including `http://localhost:3000`
- `BETTER_AUTH_URL` set to the API origin in local development (`http://localhost:5000`)
- A strong `BETTER_AUTH_SECRET` (required in production)

Replace all example placeholders with your own values. Never commit `.env`.

### 4. Optional seed data

Seed the default departments:

```bash
npm run seed:departments
```

Create or promote an admin using your own `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optional `ADMIN_NAME` values:

```bash
npm run seed:admin
```

The seed command promotes an existing account without changing its password, or creates a new admin account when none exists.

### 5. Start the API

```bash
npm run dev
```

The API listens on [http://localhost:5000](http://localhost:5000) by default. Verify it with `GET http://localhost:5000/api/v1/health`.

### 6. Start the client

Configure the client with `NEXT_PUBLIC_API_URL=http://localhost:5000` and run its development server. See the [client README](https://github.com/HridoyAhmedRafi/care-sync-client#readme).

### 7. Optional Google OAuth

Configure both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and register the callback URL for your environment:

- Local: `http://localhost:5000/api/auth/callback/google`
- Production: `https://care-sync-client-tawny.vercel.app/api/auth/callback/google` (forwarded by the client auth proxy)

## 🔑 Environment Variables

All variables are validated at startup with Zod. Copy `.env.example` to `.env` and replace placeholders with your own values.

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV` | No | Runtime mode: `development`, `test`, or `production`; defaults to `development`. |
| `PORT` | No | HTTP listening port for the local server; defaults to `5000`. |
| `CLIENT_URL` | No | Comma-separated list of allowed/trusted client origins used for CORS, Better Auth trusted origins, and default Stripe return URLs; defaults to the local client origin. |
| `MONGODB_URI` | Yes | MongoDB connection URI. Required to start the API and required by production validation. |
| `DB_NAME` | No | MongoDB database name; defaults to `care-sync-db`. |
| `BETTER_AUTH_URL` | No | Public auth origin without a trailing slash, used by Better Auth and as JWT issuer/audience/JWKS base. Locally the API origin; in production the HTTPS frontend auth-proxy origin matching one `CLIENT_URL` origin. Defaults to the local API origin. |
| `BETTER_AUTH_SECRET` | Production | Better Auth signing secret. Optional in development, required in production; use a generated strong random value. |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth client ID; must be configured together with `GOOGLE_CLIENT_SECRET` to enable Google sign-in. |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth client secret; server-side only. |
| `IMGBB_API_KEY` | Optional | ImgBB API key used by the authenticated image upload endpoint. |
| `STRIPE_SECRET_KEY` | Optional | Stripe server secret key enabling hosted Checkout and payment API features. |
| `STRIPE_WEBHOOK_SECRET` | Optional | Stripe webhook signing secret used to verify webhook signatures; required for signed webhook processing. |
| `STRIPE_PUBLISHABLE_KEY` | Optional | Accepted by environment validation but currently unused by server code; hosted Checkout does not need a client key. |
| `STRIPE_SUCCESS_URL` | Optional | Hosted Checkout success-return URL override; defaults to the first `CLIENT_URL` origin plus `/payments/success`. The Checkout Session ID is appended automatically. |
| `STRIPE_CANCEL_URL` | Optional | Hosted Checkout cancel-return URL override; defaults to the first `CLIENT_URL` origin plus `/payments/cancel`. The Checkout Session ID is appended automatically. |
| `ADMIN_EMAIL` | Seed only | Admin account email used by `npm run seed:admin`. |
| `ADMIN_PASSWORD` | Seed only | Admin account password used by `npm run seed:admin`; must satisfy the signup password policy (at least 6 characters with one uppercase and one lowercase letter). |
| `ADMIN_NAME` | Optional | Display name used when creating a seeded admin; defaults to `CareSync Admin`. |
| `GEMINI_API_KEY` | Optional | Google AI Studio API key enabling the server-side AI Health Assistant. |
| `GEMINI_MODEL` | No | Gemini model identifier; defaults to `gemini-3.5-flash-lite`. |

> [!IMPORTANT]
> Production validation requires `MONGODB_URI`, `BETTER_AUTH_SECRET`, an HTTPS `BETTER_AUTH_URL` matching one allowed `CLIENT_URL` origin, and Google OAuth credentials configured together. Never commit `.env` or expose server credentials to the client repository or any `NEXT_PUBLIC_*` variable.

## 📜 Available npm Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the API in watch mode with `tsx` |
| `npm run build` | Bundle the server and Vercel function entry into `dist/` with tsup |
| `npm run start` | Run the built `dist/server.js` (build first) |
| `npm run typecheck` | Run TypeScript checking with `tsc --noEmit` |
| `npm test` | Run the configured Node.js test suite with `node --import tsx --test` |
| `npm run seed:admin` | Create a new admin account or promote an existing one |
| `npm run seed:departments` | Insert the default department records |

The automated test suite covers AI safety/validation/rate-limit/Gemini/service behavior, appointment cancellation and medical context, signup password validation, admin validation, featured specialist selection, provider status rules, user/patient/support validation, AI and support rate-limit helpers, and error middleware. It is not a complete end-to-end suite for every workflow.

The GitHub Actions workflow in `.github/workflows/ci.yml` runs typecheck, tests, and the production build on pushes and pull requests using Node.js 22, with no secrets and no deployment step.

## 🌐 API Base Path & Endpoint Groups

| Base path | Purpose |
| --- | --- |
| `/` | API metadata response |
| `/api/auth/*` | Better Auth endpoints (session, signup, sign-in, Google OAuth, JWT token/JWKS) |
| `/api/v1` | Versioned REST API |

### Important endpoint groups

| Area | Base path / endpoints | Access |
| --- | --- | --- |
| Health | `GET /api/v1/health` | Public |
| Auth profile | `GET /api/v1/auth/providers` (public); `GET` / `PATCH /api/v1/auth/me` | Public / authenticated |
| Discovery | `GET /api/v1/doctors`, `/doctors/:id`, `/clinics`, `/clinics/:id`, `/featured/specialists`, `/providers/locations`, `/departments` | Public |
| Availability | `GET /api/v1/doctors/:id/availability`, `/doctors/:id/slots` | Public |
| Public reviews | `GET /api/v1/doctors/:id/reviews` | Public |
| Patient appointments | `GET` / `POST /api/v1/appointments`; `GET /appointments/:id`; `PATCH /appointments/:id/cancel` | `user` |
| Payments | `POST /api/v1/payments/checkout`; `GET /payments`, `/payments/appointments/:appointmentId`, `/payments/checkout-sessions/:sessionId`, `/payments/:id`, `/payments/:id/receipt` | `user` |
| Stripe webhook | `POST /api/v1/payments/webhook` | Stripe signature verified |
| Prescriptions | `GET /api/v1/prescriptions/my` (patient); `GET /prescriptions/:id`, `/prescriptions/:id/print` (patient or operator); `POST /appointments/:id/prescriptions` (approved operator) | `user` / `operator` |
| Reviews | `POST /api/v1/reviews`; `GET /reviews/my`; `PATCH /reviews/:id` | `user` |
| Medical history | `GET` / `PUT /api/v1/patient/medical-history` | `user` |
| AI Health Assistant | `POST /api/v1/ai/health-assistant` | `user` |
| Operator onboarding | `GET /api/v1/operator/application`, `/operator/profile`; `POST /operator/profile`, `/operator/profile/submit`; `PATCH /operator/profile` | `operator` |
| Operator workspace | `GET /api/v1/operator/dashboard`, `/operator/slots`, `/operator/appointments`, `/operator/appointments/:id`, `/operator/appointments/:id/medical-context`, `/operator/prescriptions`, `/operator/analytics/overview`; `POST /operator/slots`, `/operator/slots/bulk`; `PATCH` / `DELETE /operator/slots/:id`; `PATCH /operator/slots/:id/block`, `/unblock`; `PATCH /operator/appointments/:id/status` | Approved `operator` |
| Admin management | `/api/v1/admin/operators` (list, approve, reject); `/admin/users` (list, role update); `/admin/departments` (CRUD); `/admin/providers` (list, detail, approve, reject, suspend, reactivate); `/admin/appointments`; `/admin/transactions`; `/admin/reviews` (list, detail, visibility); `/admin/analytics/overview`, `/doctors`, `/revenue` | `admin` |
| Support | `POST /api/v1/support/tickets` | Public (rate-limited) |
| Uploads | `GET /api/v1/uploads/status`; `POST /api/v1/uploads/image` | Authenticated (image route uses an 8 MiB JSON limit) |

## 📁 Project Structure

```text
care-sync-server/
├── .github/workflows/ci.yml      # Typecheck, tests, and build CI workflow
├── .env.example                  # Safe environment variable placeholders
├── vercel.json                   # Routes all paths to the Vercel Node function
├── tsup.config.ts                # Bundles src/server.ts and src/index.ts to dist/
├── src/
│   ├── config/
│   │   ├── env.ts                # Zod environment validation and feature flags
│   │   ├── database.ts           # MongoDB client/database lifecycle
│   │   └── indexes.ts            # Idempotent index creation on startup
│   ├── lib/
│   │   ├── auth.ts               # Better Auth configuration and hooks
│   │   ├── jwt.ts                # Remote JWKS and JWT verification
│   │   ├── stripe.ts             # Stripe client, fee conversion, checkout URLs
│   │   └── imgbb.ts              # ImgBB upload client
│   ├── middlewares/
│   │   ├── auth.middleware.ts    # requireAuth, requireRole, requireApprovedOperator
│   │   ├── error.middleware.ts   # Centralized API error and 404 handling
│   │   └── *.test.ts             # Middleware tests
│   ├── modules/
│   │   ├── admin/                # Operator approval, user roles, admin routes
│   │   ├── ai/                   # AI Health Assistant, safety, Gemini, rate limit, tests
│   │   ├── analytics/            # Operator/admin analytics
│   │   ├── appointment/          # Booking, cancellation, status flow, medical context
│   │   ├── auth/                 # Profile routes and password policy validation
│   │   ├── department/           # Public and admin department management
│   │   ├── operator/             # Application status and dashboard gate
│   │   ├── patient/              # Patient medical history
│   │   ├── payment/              # Checkout, webhook, worker, receipts, transactions
│   │   ├── prescription/         # Prescription issuance and retrieval
│   │   ├── provider/             # Discovery, featured specialists, onboarding, verification
│   │   ├── review/               # Reviews and moderation
│   │   ├── slot/                 # Availability and operator slot management
│   │   ├── support/              # Support tickets, validation, rate limit
│   │   ├── upload/               # Image upload and validation
│   │   └── user/                 # User records and profile validation
│   ├── routes/
│   │   ├── index.ts              # Mounts all API routers under /api/v1
│   │   └── health.route.ts       # GET /api/v1/health
│   ├── scripts/
│   │   ├── seed-admin.ts         # Create or promote an admin account
│   │   └── seed-departments.ts   # Seed default departments
│   ├── types/                    # Shared server-side types (Express augmentations)
│   ├── utils/                    # ApiError, asyncHandler, response helpers, validation, pagination
│   ├── app.ts                    # Express app, middleware, CORS, webhook, route mounting
│   ├── server.ts                 # Local HTTP server, expiry worker, graceful shutdown
│   └── index.ts                  # Vercel function entry with cached bootstrap
```

## 🔒 Security & Configuration Notes

- **Environment validation** — `src/config/env.ts` validates all configuration at startup and enforces production requirements. Startup fails with a clear error when configuration is invalid.
- **HTTP hardening** — Helmet security headers are enabled, `x-powered-by` is disabled, and CORS uses an exact origin allowlist with credentials.
- **Request body limits** — general JSON and URL-encoded bodies are limited to 1 MiB. Only `POST /api/v1/uploads/image` uses an 8 MiB JSON parser to accommodate base64-encoded images up to 5 MiB.
- **Raw webhook body** — the Stripe webhook route is registered before `express.json()` so signature verification uses the untouched raw body. Better Auth is also mounted before the JSON parser.
- **Server-side authorization** — every protected route verifies the JWT signature, active session, user record, role, and (where required) operator approval. Client route guards are not trusted as a security control.
- **Privilege protection** — Better Auth database hooks strip server-managed fields from generic user updates; signup derives roles and approval state on the server; admin role changes protect against self-demotion and removing the last admin.
- **Uploads** — uploads accept PNG, JPEG, WebP, or GIF data URLs/base64, validate decoded size, and require authentication. The ImgBB key remains server-side.
- **Rate limits** — support tickets allow 5 requests per 10 minutes per client key; the AI Health Assistant allows 10 requests per 5 minutes per authenticated user. These limiters are in-memory and therefore instance-scoped on Vercel; Better Auth's in-memory rate limits share that limitation.
- **Serverless payment expiry** — the 15-second expiry worker runs only in the local long-running server. On Vercel, deadlines are reconciled during relevant API requests and Stripe webhooks, so cancellation and slot release can be delayed when no request or webhook arrives after a deadline. No external scheduler is configured.
- **Database bootstrap** — the Vercel function connects to MongoDB and ensures indexes on its first request in each warm instance; the health endpoint reports the connection state captured by that instance rather than pinging the database on every request.
- **Secrets management** — never commit `.env`, real database credentials, OAuth secrets, Stripe keys, ImgBB keys, Gemini keys, or seed passwords. `.env.example` contains only safe placeholders.
- **No bundled credentials** — no test or demo accounts are included. The [Demo Credentials](#-demo-credentials) section in this README contains placeholders for Admin, Operator, and Patient accounts that must be filled in manually with separately provisioned credentials. Provision accounts through signup, or seed an admin locally with `npm run seed:admin` and your own environment values.
- **Deployment** — `vercel.json` routes all paths to `src/index.ts`; use the repository root as the Vercel project root and do not set a custom output directory.

## 🔗 Related Links

- [CareSync Client Repository](https://github.com/HridoyAhmedRafi/care-sync-client)
- [CareSync Client README](https://github.com/HridoyAhmedRafi/care-sync-client#readme)
- [Live API](https://care-sync-server-iota.vercel.app)
- [Live Client Application](https://care-sync-client-tawny.vercel.app)
