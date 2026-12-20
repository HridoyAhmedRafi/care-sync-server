# CareSync Server — Progress

## Project overview

Express API server for CareSync, a healthcare appointment booking and telehealth platform. Separate repository from the Next.js client (`../care-sync-client`); never create a monorepo or nest one repo inside the other. Stack: Node.js, Express 5, TypeScript (ESM), MongoDB Atlas via MongoDB Native Driver (no Mongoose), Zod validation, modular architecture, Better Auth (email/password + Google OAuth) with JWT plugin and RBAC (roles: `admin`, `operator`, `user`), Stripe Checkout + webhooks, ImgBB image hosting, backend-only AI integration. Vercel is the server deployment target; no deployment was performed in this task.

## Current development phase

Phase 11 — Milestone 5 (Security Hardening & Final QA) is complete. The current checkout contains no GitHub Actions workflows; no CI changes were made as part of this milestone.

Repository state: Phases 1–9 are implemented and verified (server foundation, authentication, departments, provider profiles, admin verification, public catalog discovery, ImgBB image uploads, slots, atomic booking, patient/operator/admin appointment workflows, Stripe Checkout payments with 15-minute deadline, verified webhooks, expiry worker, receipts and admin transaction audit, Phase 8 digital prescriptions and reviews/ratings with moderation, Phase 9 read-only operator/admin analytics). Phase 10 adds the backend-only AI Health Assistant at `POST /api/v1/ai/health-assistant` (patient `user` role only): Google AI Studio Gemini via the official `@google/genai` SDK, deterministic emergency pre-screen, strict Zod request/response validation, in-memory per-user rate limiting, safety-hardened system instructions, sanitized plain-text replies, and database-backed department/doctor recommendations kept separate from AI guidance. No conversations or new medical data are stored. Two pre-Phase 10 corrections remain intact: appointment DTOs expose the configured `paymentCurrency` for informational operator payment display, and the client public navbar exposes the AI Health Assistant route (now a working chat UI in Phase 10).

User role management: the existing Admin-only MongoDB Native Driver APIs remain authoritative. Active Administrator demotion now uses a MongoDB transaction for the count guard and update, counts approved or legacy Admin accounts as active, and preserves self-role and last-active-Administrator protection.

### Role-based dashboard profile update API
- Added authenticated `PATCH /api/v1/auth/me`. The target identity comes only from `req.authUser.id`; the request body cannot select a user ID. MongoDB Native Driver update logic only writes `name` and `image`.
- Added a strict Zod schema that rejects email, role, account type, approval status, verification status, IDs, unknown keys, and empty updates. This endpoint never calls Better Auth's account email update flow.
- Added focused schema tests for allowed fields, protected-field rejection, empty values, and invalid image URLs.
- `npm test` — passed, 27/27; `npm run typecheck` — passed; `npm run build` — passed.
- No database-backed route integration test or live signed-in profile update was run. Existing test coverage validates the strict update contract without touching a database or production data.

### Phase 11 — Milestone 1: Documentation & Environment Setup
- Added a server README describing the existing API, architecture, scripts, local setup, external integrations, and validated environment variables.
- Reviewed and annotated `.env.example` with safe local examples and explicit replacement placeholders; no actual `.env` file was read or changed.
- Verified the documented npm commands against `package.json` and compared environment example names with `src/config/env.ts` and seed-script usage.
- Documented that `STRIPE_PUBLISHABLE_KEY` is accepted by validation but is not currently used by server source.
- Milestone 1 is complete. Await approval before Milestone 2.

### Phase 11 — Milestone 2: Server Deployment Configuration Preparation
- The original deployment preparation targeted a long-running Node.js service and removed the then-existing Vercel routing configuration. That target was incorrect for this project and has been replaced with Vercel configuration below.
- `npm run typecheck` — passed.
- `npm run build` — passed; tsup emitted ESM `dist/server.js`.
- The compiled entrypoint exists, passes `node --check`, and matches both `package.json` `main` and `npm start` (`node dist/server.js`).
- `npm test` — 21/21 passed with `DOTENV_CONFIG_PATH` set to a nonexistent temporary path so the test process did not load `.env`.
- `git diff --check` — passed.
- The server was not launched because startup connects to MongoDB and runs index creation; no database changes or live deployment were performed.
- Milestone 2 verification is complete.

### Vercel deployment correction and integration verification
- Removed obsolete deployment metadata and replaced the server routing configuration with a single TypeScript Vercel Function entry at `src/index.ts`; the handler reuses one initialized Express app and MongoDB Native Driver connection per warm function instance.
- Kept `src/server.ts` as the local long-running entry point. The serverless handler does not call `app.listen()` or start the in-process payment-expiry worker.
- Confirmed `CLIENT_URL` is the single source for the CORS allowlist and Better Auth trusted origins. Its parser trims comma-separated values and trailing slashes; the browser `Origin` is matched exactly. `BETTER_AUTH_URL` is independently used as Better Auth's base URL.
- The reported CORS 403 was reproducible earlier in this investigation. At final live verification, the configured production client origin returned `200` with `Access-Control-Allow-Origin` on the health and API-root requests, `204` on OPTIONS with credentials and requested headers allowed, and `200` with a `null` session body from Better Auth. An untrusted origin remained rejected with `403`.
- The deployed environment values themselves were not read or exposed. The successful live CORS responses establish that the currently responding deployment recognizes the production client origin; the earlier 403 no longer reproduces. The exact historic deployment/environment state that produced it cannot be confirmed without Vercel deployment metadata.
- `npm test` — 21/21 passed; `npm run typecheck` — passed with the new function entry.
- `npm run build` — passed in an isolated source copy after a clean install; tsup emitted both `dist/server.js` and `dist/index.js`. The workspace dependency install was blocked because its existing esbuild executable was in use; no package manifest or lockfile changed.
- Vercel routing JSON and the compiled Express default export were validated locally. The new function itself has not been deployed or exercised on Vercel.
- Payment expiration remains request/webhook-driven on Vercel; without an external scheduler, an overdue unpaid appointment may not be cancelled and its slot released until a relevant request or webhook occurs. The process-local AI and Better Auth rate limits are not shared across function instances.
- No live deployment, Vercel dashboard change, environment-file access, commit, or push was performed.

### Phase 11 — Milestone 5: Security Hardening & Final QA
- Read-only security review reported no verified vulnerabilities. Reviewed session validation and fresh DB-backed role checks, route-level role gates, patient/provider record ownership, strict request validation, CORS allowlisting, Helmet headers, centralized error responses, AI patient-only access/emergency handling, and Stripe signature/idempotency/amount checks.
- Fixed the confirmed image upload body-limit mismatch. The default JSON limit remains 1 MiB; only `POST /api/v1/uploads/image` skips that parser and uses an 8 MiB parser after authentication. The upload validator still caps decoded image bytes at 5 MiB.
- Local smoke check: a 1.1 MiB unauthenticated upload request returned 401, confirming authentication rejects it before the route parser; no authenticated upload or ImgBB operation was attempted.
- `npm test` — 21/21 passed with `DOTENV_CONFIG_PATH` set to a nonexistent path so tests did not load `.env`; `npm run typecheck` and `npm run build` passed.
- Local API root and health GET requests returned 200; an unknown API path returned 404. No database writes or production services were used by these checks.
- The full signed-in patient/operator/admin workflows and live OAuth, Stripe, Gemini, and ImgBB integrations were not re-exercised: no authorized test identities or isolated test dataset were provided. Existing automated tests remain limited to AI and error middleware; earlier-phase integration behavior is not covered by `npm test`.
- No CI workflow files were present, and none were created. No deployment was performed.
- Production risks remain: keep one server instance while the payment expiry worker, Better Auth rate limits, and AI limiter are process-local; no general API-wide limiter is configured, so verify suitable edge-level abuse protection; use monitored automatic restarts; manually verify production OAuth/CORS, Stripe webhook, MongoDB access/index state, and provider credentials before launch.

### Patient appointment cancellation correction
- Patient cancellation is now permitted only while an appointment is `pending`; the response DTO no longer advertises cancellation for confirmed or later statuses.
- The cancellation endpoint verifies the patient owner and uses a single-document conditional update requiring that same owner, `status: "pending"`, and a future appointment start. If operator confirmation wins the race, the patient's update matches no document and returns `409`; operator/admin cancellation behavior is unchanged.
- Added focused unit tests for the patient cancellation status/date rule, ownership/status/date constraints in the atomic filter, and the confirmation-first race condition.
- `npm test` — passed, 24/24 tests (including 3 new cancellation tests); `npm run typecheck` — passed; `npm run build` — passed.
- Tests use the repository's existing Node test runner and no database or production credentials. Database-level route integration and a live concurrent request were not run.

### Patient appointment ordering
- Patient appointment listings now sort by booking creation time descending (`createdAt: -1`, `_id: -1` as a stable tie-breaker) before pagination, so new bookings remain first across refreshes, scope/status filters, and pages. Added a matching `{ patientId: 1, createdAt: -1, _id: -1 }` index for the patient list.
- Operator appointment ordering still uses the existing scope-based appointment-time sort.
- `npm test` — passed, 24/24 tests; `npm run typecheck` — passed; `npm run build` — passed. The repository has no database-backed appointment-list test, so persisted ordering was validated from the MongoDB query pipeline rather than a live database fixture.

### Patient prescription ordering
- The patient prescription list now sorts by creation time descending (`createdAt: -1`, `_id: -1` tie-breaker) before pagination and uses a matching patient/creation-time index. Its authenticated patient-ID filter is unchanged.
- Operator prescription ordering remains based on `issuedAt`.
- `npm test` — passed, 24/24 tests; `npm run typecheck` — passed; `npm run build` — passed. No database-backed prescription-list test is configured.

## Completed tasks

### Phase 1
- Repository inspection and architecture planning.
- Created this `PROGRESS.md`.

### Phase 2
- Added TypeScript (`typescript` v7, `tsx`, `@types/node`, `@types/express`, `@types/cors`) with strict ESM `tsconfig.json` (`NodeNext`, `rootDir: src`, `outDir: dist`).
- Added scripts: `dev` (`tsx watch src/server.ts`), `build` (`tsc -p tsconfig.json`), `start` (`node dist/server.js`), `typecheck` (`tsc --noEmit`).
- Installed runtime deps: `mongodb`, `zod`, `helmet`, `cors` (with existing `express`, `dotenv`).
- Implemented Zod environment validation in `src/config/env.ts`; added `.env.example`.
- Implemented MongoDB native driver connection helper in `src/config/database.ts`.
- Split `app.ts` (middleware + routes + error handling) from `server.ts` (DB connect, listener, graceful shutdown on SIGINT/SIGTERM).
- Added Helmet, CORS allowlist using `CLIENT_URL`, JSON/urlencoded body parsing (1 MB limit), `ApiError`, centralized error + 404 middleware.
- Added `GET /` API info and `GET /api/v1/health` health check.
- Added shared utilities: `ApiError`, `asyncHandler`, `sendSuccess`/`sendNoContent`.
- Updated `.gitignore` (`dist`, `*.log`, `.DS_Store`).
- Verified local dev servers: client on `http://localhost:3000`, server on `http://localhost:5000`.

### Phase 3 — Authentication Foundation
- Installed `better-auth`, `@better-auth/mongo-adapter`, and `jose` on the server.
- Implemented Better Auth instance in `src/lib/auth.ts`:
  - MongoDB native adapter using the existing database connection.
  - Email/password enabled (`requireEmailVerification: false`); password reset/email verification not implemented.
  - Google OAuth social provider configured from `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` when both are present.
  - JWT plugin issuing 15-minute access tokens signed via JWKS (`/api/auth/jwks`), issuer/audience = `BETTER_AUTH_URL`; JWT payload includes `sid` (session id), `role`, `accountType`, `approvalStatus`.
  - `user.additionalFields`: `role` (server-managed, `input: false`), `accountType` (`input: true`, validated), `approvalStatus` (server-managed, `input: false`).
  - `databaseHooks.user.create.before` maps validated registration type to server-assigned role/status:
    - `patient` (or omitted) → `role: "user"`, `approvalStatus: "approved"`.
    - `doctor` → `role: "operator"`, `approvalStatus: "pending"`.
    - Any other `accountType` (e.g. `admin`) is rejected with `400`.
    - Client-supplied `role` / `approvalStatus` are ignored/overwritten; public admin signup is impossible.
  - `databaseHooks.user.update.before` strips `role`, `accountType`, `approvalStatus` from generic profile updates.
  - Production cookie attributes set to `HttpOnly`, `Secure`, `SameSite=None` for cross-origin Vercel deployment; trusted origins from `CLIENT_URL`.
- Mounted Better Auth on Express at `/api/auth/*splat` using `toNodeHandler(auth)` before the JSON body parser; CORS/Helmet apply to auth endpoints.
- Implemented JWT verification (`src/lib/jwt.ts`) using `jose` `createRemoteJWKSet` against `BETTER_AUTH_URL/api/auth/jwks`.
- Implemented authentication/RBAC middleware (`src/middlewares/auth.middleware.ts`):
  - `requireAuth` parses `Authorization: Bearer <jwt>`, verifies signature/issuer/audience/expiry, checks the session still exists and is unexpired (immediate invalidation on logout), then loads the authoritative user record from MongoDB (fresh role/approval status, not trusting JWT role claims).
  - `requireRole(...roles)` enforces role access with `403` responses.
  - `requireApprovedOperator` blocks pending/rejected operators from restricted operator routes.
- Added user module (`src/modules/user/`): user document/profile interfaces, collection helpers, safe public profile mapping, lookup by id/email, update helper, active-session check.
- Added auth module (`src/modules/auth/`):
  - `GET /api/v1/auth/providers` (public) → `{ emailPassword: true, google: <configured> }`.
  - `GET /api/v1/auth/me` (Bearer JWT required) → current profile + role/accountType/approvalStatus.
- Added operator module (`src/modules/operator/`):
  - `GET /api/v1/operator/application` — operator only; returns current approval status.
  - `GET /api/v1/operator/dashboard` — operator + approved only; pending/rejected operators receive `403`.
- Added admin module (`src/modules/admin/`):
  - `GET /api/v1/admin/operators?status=pending|approved|rejected|all` — admin only.
  - `PATCH /api/v1/admin/operators/:id/approve` — admin only; rejects non-operator targets with `400`.
  - `PATCH /api/v1/admin/operators/:id/reject` — admin only.
- Added secure admin seed script `src/scripts/seed-admin.ts` and `npm run seed:admin`:
  - Reads `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` from env (not committed); creates admin through Better Auth and sets `role: "admin"`, `approvalStatus: "approved"`, `emailVerified: true`; idempotently promotes an existing account without changing its password.
  - Never prints passwords/secrets.
- Extended env validation (`src/config/env.ts`): `BETTER_AUTH_URL` (default `http://localhost:5000`), `BETTER_AUTH_SECRET` (required in production), optional `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (must be set together), optional `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NAME`. Updated `.env.example`.
- Server startup (`src/server.ts`) now requires a working MongoDB connection and initializes Better Auth before creating the app.
- Added `BETTER_AUTH_URL=http://localhost:5000` and a generated `BETTER_AUTH_SECRET` to local `.env` (gitignored, not printed).
- Tested signup/login/logout, JWT issuance/verification, role escalation attempts, admin approval/rejection, pending/approved/rejected operator access, CORS preflight, and Google OAuth configuration. Test data was removed from MongoDB afterwards (collections left empty).

### Changed / created files (Phase 3)
- `package.json`, `package-lock.json`, `.env.example`
- `src/config/env.ts`
- `src/lib/auth.ts`, `src/lib/jwt.ts`
- `src/middlewares/auth.middleware.ts`
- `src/types/express.d.ts`
- `src/modules/user/user.interface.ts`, `src/modules/user/user.service.ts`
- `src/modules/auth/auth.controller.ts`, `src/modules/auth/auth.route.ts`
- `src/modules/operator/operator.controller.ts`, `src/modules/operator/operator.route.ts`
- `src/modules/admin/admin.service.ts`, `src/modules/admin/admin.controller.ts`, `src/modules/admin/admin.route.ts`, `src/modules/admin/admin.validation.ts`
- `src/scripts/seed-admin.ts`
- `src/app.ts`, `src/server.ts`, `src/routes/index.ts`
- `PROGRESS.md`

### Phase 5 — Catalog & Discovery
- **Departments**:
  - Added department module (`src/modules/department/`): `department.interface.ts`, `department.model.ts`, `department.validation.ts`, `department.service.ts`, `department.controller.ts`, `department.admin.controller.ts`, `department.route.ts`.
  - Collection `departments`: `{ _id, name, nameKey, slug, description, icon, isActive, createdAt, updatedAt }`; unique indexes on `slug` and normalized `nameKey` prevent duplicate departments; `isActive` index.
  - Admin CRUD: list all/filter by `status=active|inactive|all`, create, update (name/slug uniqueness checks), delete (blocked with conflict if referenced by any provider), activate/deactivate via update. Public list returns only active departments with real `doctorCount` and `clinicCount` computed from approved+active providers.
  - Seed script `src/scripts/seed-departments.ts` (`npm run seed:departments`) idempotently creates initial departments: Cardiology, Neurology, Pediatrics, Dermatology, Orthopedics, General Medicine. Seeded in local DB (6 departments).
- **Provider profiles & verification**:
  - Added provider module (`src/modules/provider/`): `provider.interface.ts`, `provider.model.ts`, `provider.validation.ts`, `provider.service.ts`, `provider.controller.ts`, `provider.admin.controller.ts`, `provider.operator.controller.ts`, `provider.route.ts`.
  - Collection `providers`: `{ _id, ownerId, providerType ("doctor"|"clinic"), name, slug, image, bio, departmentIds (first = primary specialty), qualifications, licenseNumber, experienceYears, consultationFee, location, address, consultationModes, clinicId, documentUrls, verificationStatus ("pending"|"approved"|"rejected"|"suspended"), rejectionReason, isActive, verifiedAt, verifiedBy, suspendedAt, statusHistory, createdAt, updatedAt }`.
  - Indexes (`src/config/indexes.ts`, run via `ensureIndexes()` on server startup): unique provider `slug`, unique `ownerId`; compound public-discovery indexes on `{providerType, verificationStatus, isActive}` combined with `departmentIds`, `location`, `consultationFee`, `experienceYears`, `createdAt`; admin queue index `{verificationStatus, updatedAt}`; `clinicId` affiliation index.
  - Operator profile endpoints (auth + `operator` role): `GET /api/v1/operator/profile`, `POST /api/v1/operator/profile` (create -> pending, inactive), `PATCH /api/v1/operator/profile` (own profile only; strict Zod schemas reject ownerId/verificationStatus/isActive injection; providerType immutable after create; editing verification-relevant fields on an approved profile resets to pending/inactive; rejected profile update resets to pending), `POST /api/v1/operator/profile/submit` (resubmit rejected profile).
  - Admin provider endpoints (auth + `admin` role): `GET /api/v1/admin/providers?status=...`, `GET /api/v1/admin/providers/:id`, `PATCH /api/v1/admin/providers/:id/approve`, `PATCH /api/v1/admin/providers/:id/reject` (required reason), `PATCH /api/v1/admin/providers/:id/suspend`, `PATCH /api/v1/admin/providers/:id/reactivate`. Status changes recorded in `statusHistory` with timestamps and admin actor; provider status synced with owner user `approvalStatus`; existing operator approve/reject endpoints also sync provider status.
  - Public visibility requires `verificationStatus: "approved"` AND `isActive: true`. Public DTO hides owner, license number and document URLs; clinic DTO includes `doctorCount`; clinic detail returns affiliated public doctors.
- **Public discovery API**:
  - `GET /api/v1/doctors` and `GET /api/v1/clinics` — verified+active listings with compound filters `q`, `department` (slug, matches `departmentIds`), `location`, `minFee`, `maxFee`, `providerType`; whitelisted sorting `relevance|fee_asc|fee_desc|experience|newest`; server-side pagination via `.skip()`/`.limit()` with metadata `{ total, page, pageSize, totalPages }`; pagination validated and capped (`pageSize` default 9, max 24); regex inputs escaped to prevent query injection.
  - `GET /api/v1/doctors/:id`, `GET /api/v1/clinics/:id` — public detail for approved+active providers; unapproved/suspended hidden as not found.
  - `GET /api/v1/departments` — active departments with real counts.
  - `GET /api/v1/featured/specialists?limit=1..12` — featured approved+active specialists.
  - `GET /api/v1/providers/locations` — distinct public locations for filter UI.
- **ImgBB image upload**:
  - Added `src/lib/imgbb.ts` and upload module (`src/modules/upload/`): `GET /api/v1/uploads/status` (auth required) reports `{ configured: boolean }`; `POST /api/v1/uploads/image` (auth required) validates base64 data URL (`png/jpeg/webp/gif`, max 5 MB), uploads profile/avatar images to ImgBB using server-side `IMGBB_API_KEY`, returns 503 when key unset. Private medical/license documents are intentionally not uploaded to ImgBB; providers store document URLs via a storage abstraction field.
  - Added optional `IMGBB_API_KEY` to env validation and `.env.example` (server-side only).
- **Shared utilities**: `src/utils/objectId.ts`, `src/utils/pagination.ts`, `src/utils/validate.ts`; `src/server.ts` calls `ensureIndexes()` after DB connect; `src/routes/index.ts` wires departments, uploads and public provider routes.
- **Commits (Phase 5)** — all pushed to `origin main`:
  - `45389ef` — `feat: add department management and catalog indexes`
  - `17c6e14` — `feat: add provider profiles, verification workflow and discovery API`
  - `9442f5f` — `feat: add ImgBB image upload utility and wire catalog routes`
  - (docs commit for this `PROGRESS.md` update)

### Global Image Upload System (server enforcement)
- Reused the existing `src/lib/imgbb.ts` and `src/modules/upload/` endpoint/service (`GET /api/v1/uploads/status`, `POST /api/v1/uploads/image`, auth required, base64 data URL validation for png/jpeg/webp/gif max 5 MB); no duplicate upload system added and `IMGBB_API_KEY` remains server-side only.
- `src/modules/provider/provider.validation.ts`: `createProviderSchema` now requires `image` as a valid `http(s)` URL (the internally stored ImgBB URL returned by the upload endpoint); update schema keeps `image` optional for partial updates.
- `src/modules/provider/provider.service.ts`: `submitOwnProviderProfile` now rejects submission with `400` when the provider profile has no stored image (in addition to client-side required validation); existing provider/profile records and DB fields are unchanged.
- `src/lib/imgbb.ts`: unconfigured-upload error message now says image uploads are currently unavailable because the server is not configured for image hosting (removed old "provide a profile image URL instead" fallback instruction).

### Changed / created files (Global Image Upload System)
- `src/lib/imgbb.ts`
- `src/modules/provider/provider.validation.ts`
- `src/modules/provider/provider.service.ts`
- `PROGRESS.md`

### Changed / created files (Phase 5)
- `package.json` (added `seed:departments` script), `.env.example`
- `src/config/env.ts`, `src/config/indexes.ts` (new)
- `src/lib/imgbb.ts` (new)
- `src/utils/objectId.ts`, `src/utils/pagination.ts`, `src/utils/validate.ts` (new)
- `src/modules/department/` (new): `department.interface.ts`, `department.model.ts`, `department.validation.ts`, `department.service.ts`, `department.controller.ts`, `department.admin.controller.ts`, `department.route.ts`
- `src/modules/provider/` (new): `provider.interface.ts`, `provider.model.ts`, `provider.validation.ts`, `provider.service.ts`, `provider.controller.ts`, `provider.admin.controller.ts`, `provider.operator.controller.ts`, `provider.route.ts`
- `src/modules/upload/` (new): `upload.validation.ts`, `upload.controller.ts`, `upload.route.ts`
- `src/modules/admin/admin.route.ts`, `admin.controller.ts`, `admin.service.ts` (provider routes + operator status sync)
- `src/modules/operator/operator.route.ts` (provider profile routes)
- `src/scripts/seed-departments.ts` (new)
- `src/routes/index.ts`, `src/server.ts`
- `PROGRESS.md`

### Phase 6 — Slots & Appointment Booking
- **Date/time utilities** (`src/utils/dateTime.ts`): strict `YYYY-MM-DD` and `HH:MM` parsing, `buildLocalDateTime`, `addDaysToDateString`, `differenceInDays`.
- **Slots module** (`src/modules/slot/`: `slot.interface.ts`, `slot.model.ts`, `slot.validation.ts`, `slot.service.ts`, `slot.controller.ts`, `slot.operator.controller.ts`, `slot.route.ts`):
  - Collection `slots`: `{ _id, providerId, date, startTime, endTime, startMinutes, endMinutes, startAt, endAt, consultationFee, mode ("in-person"|"online"), status ("available"|"booked"|"blocked"), appointmentId, createdAt, updatedAt }`.
  - Public endpoints: `GET /api/v1/doctors/:id/availability?from=&to=` (approved+active doctors only, up to 31-day range, returns per-date `totalSlots`/`availableSlots`), `GET /api/v1/doctors/:id/slots?date=` (time, fee, mode, clinic, availability; no patient/appointment/owner data).
  - Operator endpoints (auth + operator role + `requireApprovedOperator`, provider derived from session, never from client payload): `GET /api/v1/operator/slots` (scope upcoming/previous/all, status, date, pagination), `POST /api/v1/operator/slots`, `POST /api/v1/operator/slots/bulk`, `PATCH /api/v1/operator/slots/:id`, `DELETE /api/v1/operator/slots/:id`, `PATCH /api/v1/operator/slots/:id/block`, `PATCH /api/v1/operator/slots/:id/unblock`.
  - Validation/ownership: only approved+active providers may create bookable slots; strict Zod schemas reject client owner/provider IDs; invalid dates/times, past slots, mode not offered by provider rejected; duplicate/overlapping slots for the same provider rejected (`409`) via service overlap pre-check and unique index; operators cannot edit/delete/block another provider's slot (hidden as `404`); booked slots cannot be edited/deleted/blocked; past slots cannot be edited/deleted/blocked; bulk creation validates intra-batch and existing overlaps and rolls back the whole batch on failure.
- **Appointments module** (`src/modules/appointment/`: `appointment.interface.ts`, `appointment.model.ts`, `appointment.validation.ts`, `appointment.service.ts`, `appointment.controller.ts`, `appointment.operator.controller.ts`, `appointment.admin.controller.ts`, `appointment.route.ts`):
  - Collection `appointments`: `{ _id, code, slotId, patientId, providerId, departmentId, clinicId, provider snapshot (id/name/slug/providerType/image), department snapshot, clinic snapshot, patient snapshot (id/name/email/image), date, startTime, endTime, startAt, endAt, mode, consultationFee, status, statusHistory, cancelledAt, cancelledBy, cancellationReason, createdAt, updatedAt }`.
  - Patient endpoints (auth + `user` role): `GET /api/v1/appointments` (scope upcoming/past/all, status, pagination; own appointments only), `POST /api/v1/appointments` (body only `slotId`; patient identity from session; fee/mode/provider snapshotted from slot; strict schema rejects client patientId/provider/fee), `GET /api/v1/appointments/:id` (own only), `PATCH /api/v1/appointments/:id/cancel` (own only; eligible statuses; cancellation reason optional).
  - Operator endpoints (auth + approved operator, own provider only): `GET /api/v1/operator/appointments` (scope, status, date, `q` search by appointment code or patient name/email, pagination), `GET /api/v1/operator/appointments/:id`, `PATCH /api/v1/operator/appointments/:id/status`.
  - Admin endpoints (auth + admin): `GET /api/v1/admin/appointments` (filters status, providerId, provider name, patientId, patient name/email, date, `q` code search, pagination), `GET /api/v1/admin/appointments/:id` (detail + status history, minimal sensitive data).
- **Booking & double-booking prevention**:
  - Appointment code `CS-YYYYMMDD-XXXXXXXX` with unique index; insert retries on duplicate code.
  - Atomic slot claim: conditional `findOneAndUpdate` on `slots` requiring `status: "available"`, `appointmentId: null`, `startAt > now`, setting `status: "booked"` and `appointmentId`; slot ref rolled back if appointment insert fails. Concurrent booking requests for the same slot yield exactly one `201` and one `409`.
  - No temporary holds, no `held` status, no hold expiration/TTL cleanup.
  - Cancellation (patient or operator) atomically updates appointment to `cancelled` and releases the slot (`appointmentId` matches, `status: "booked"`) to `available` when still in the future, otherwise `blocked`; released future slots can be rebooked.
- **Status workflows**:
  - Slot statuses: `available | booked | blocked`.
  - Appointment statuses: `pending | confirmed | in-progress | completed | cancelled | no-show`; new bookings start `pending`.
  - Operator transitions (conditional update on allowed source statuses): `confirmed ← pending`; `in-progress ← pending|confirmed`; `completed ← in-progress`; `cancelled ← pending|confirmed` (requires/allows optional note/reason, releases slot); `no-show ← pending|confirmed`; invalid transitions return `400`. Completed/cancelled/no-show appointments are terminal.
  - Patient cancellation allowed for own future `pending`/`confirmed` appointments; completed appointments cannot be cancelled.
- **Indexes** (`src/config/indexes.ts`, created on startup via `ensureIndexes()`):
  - `slots`: unique `uniq_slot_provider_date_start` on `{providerId, date, startMinutes}`; `slot_provider_status_time` on `{providerId, status, startAt}`; `slot_provider_date_status` on `{providerId, date, status}`; `slot_owner_time` on `{providerId, startAt}`.
  - `appointments`: unique `uniq_appointment_code` on `{code}`; `appointment_patient_time` on `{patientId, startAt}`; `appointment_provider_time` on `{providerId, startAt}`; `appointment_provider_status_time` on `{providerId, status, startAt}`; `appointment_slot` on `{slotId}`; `appointment_status_time` on `{status, startAt}`.
- **Routing**: wired slot/appointment routes in `src/routes/index.ts`, `src/modules/operator/operator.route.ts`, `src/modules/admin/admin.route.ts`.
- **Explicitly excluded from Phase 6**: Stripe Checkout, webhooks, card data, paid status, payment history/receipts (architecture remains compatible with Phase 7).

### Changed / created files (Phase 6)
- `src/utils/dateTime.ts` (new)
- `src/modules/slot/` (new): `slot.interface.ts`, `slot.model.ts`, `slot.validation.ts`, `slot.service.ts`, `slot.controller.ts`, `slot.operator.controller.ts`, `slot.route.ts`
- `src/modules/appointment/` (new): `appointment.interface.ts`, `appointment.model.ts`, `appointment.validation.ts`, `appointment.service.ts`, `appointment.controller.ts`, `appointment.operator.controller.ts`, `appointment.admin.controller.ts`, `appointment.route.ts`
- `src/config/indexes.ts`, `src/routes/index.ts`, `src/modules/operator/operator.route.ts`, `src/modules/admin/admin.route.ts`
- `PROGRESS.md`

### Phase 7 — Stripe Payments (Option B: 15-minute payment deadline)
- **Payment module** (`src/modules/payment/`): `payment.interface.ts`, `payment.model.ts`, `payment.validation.ts`, `payment.service.ts`, `payment.controller.ts`, `payment.admin.controller.ts`, `payment.webhook.controller.ts`, `payment.route.ts`, `payment.worker.ts`; shared Stripe helper `src/lib/stripe.ts`; shared slot release helper `src/modules/appointment/appointment.slot.ts`.
- **Database changes**:
  - New `transactions` collection: `{ _id, code, appointmentId, appointmentCode, slotId, patientId, providerId, providerName, amount, amountCents, currency, status ("unpaid"|"paid"|"failed"|"expired"), active, stripeCheckoutSessionId, checkoutUrl, stripePaymentIntentId, stripeEventId, failureReason, paymentDeadline, createdAt, updatedAt, paidAt, failedAt, expiredAt }`. Source of truth for payment attempts; appointment fee is snapshotted as trusted `amount`/`amountCents` (USD minor units), not duplicated appointment details beyond references/snapshots needed for audit.
  - New `stripe_events` collection: `{ _id, eventId, type, processedAt, createdAt }` with unique `eventId` for idempotent webhook processing.
  - `appointments` additions: `paymentStatus ("unpaid"|"paid"|"expired")`, `paymentDeadline`, `paidAt`, `latestTransactionId`; `statusHistory` actor supports `"system"`. DTOs add `paymentStatus`, `paymentDeadline`, `paidAt`, `canPay`, `paymentExpired`, `latestTransactionId`. New appointments start `paymentStatus: "unpaid"`, deadline `null`.
  - Indexes (`src/config/indexes.ts`): `transactions` — unique `code`, partial unique `{appointmentId}` where `active: true` (one active attempt per appointment), partial unique `stripeCheckoutSessionId`, partial `stripePaymentIntentId`, compound `{patientId, createdAt}`, `{appointmentId, createdAt}`, `{providerId, createdAt}`, `{status, createdAt}`, `{createdAt}`; `stripe_events` — unique `eventId`, `{processedAt}`; `appointments` — `{paymentStatus, paymentDeadline}`, `{patientId, paymentDeadline}`.
- **Checkout Session creation** (`POST /api/v1/payments/checkout`, auth + `user` role, strict body `{appointmentId}` only):
  - Patient identity is derived from the authenticated session; appointment must belong to the patient (`404` otherwise); only eligible unpaid, non-cancelled appointments with no paid/expired state can pay (`409`); client-supplied amounts/currency/user/appointment ownership fields are rejected (`400`).
  - Amount comes from the trusted appointment `consultationFee`, converted to USD cents only when positive, finite, ≤2 decimals and within Stripe limits (50–99,999,999 cents); invalid/zero/over-precision fees return `400` without creating a transaction or deadline. No silent rounding or currency conversion.
  - Stripe Checkout Session created server-side (`mode: "payment"`, USD) with metadata `appointmentId`, `appointmentCode`, `patientId`, `providerId`, `transactionId`, `client_reference_id = appointmentId`, `payment_intent_data.metadata`, success/cancel URLs defaulting to `${CLIENT_URL}/payments/success` / `/payments/cancel` with `?session_id={CHECKOUT_SESSION_ID}` (overridable via `STRIPE_SUCCESS_URL`/`STRIPE_CANCEL_URL`); idempotency key `checkout-session-<transactionId>`.
  - 15-minute deadline is persisted on the appointment only after the Stripe Checkout Session is successfully created; retries reuse the original appointment deadline and never reset/extend it. No payment attempt is accepted after the deadline.
  - Duplicate prevention: partial unique active transaction per appointment; repeat requests reuse an open active Stripe session URL (and reconcile paid/expired states) instead of creating a new session; concurrent requests wait briefly for in-flight session creation and otherwise return `409`; failed/cancelled-before-deadline attempts close the old Stripe session and allow a retry with a new transaction while time remains.
- **Webhook** (`POST /api/v1/payments/webhook`): mounted in `app.ts` before `express.json()` with `express.raw({ type: "application/json" })` so signatures verify against the raw body; requires `STRIPE_WEBHOOK_SECRET`; verifies with `stripe.webhooks.constructEvent`; missing/invalid signature returns `400`; records `eventId` first so duplicate deliveries return `{ received: true, duplicate: true }` without side effects; failed processing removes the event record so Stripe can retry. Handles `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed`. Payment confirmation is authoritative only from verified Stripe events or verified Stripe API reconciliation; amount/currency mismatches fail safely and never mark paid; paid transactions/appointments are never downgraded by late failed/expired events; delayed paid webhooks after expiry mark the payment paid and safely reinstate a system-cancelled appointment only if its slot is still available (otherwise they record a support follow-up note and never steal another booking).
- **Expiration & slot consistency**:
  - `startPaymentExpiryWorker()` runs on startup and every 15 seconds (`PAYMENT_EXPIRY_INTERVAL_MS = 15_000`, `unref`ed, stopped on shutdown) in the local long-running server so expiry works without website/API traffic; `processExpiredPayments()` also closes stale active sessions for cancelled appointments.
  - Lazy expiry also runs on patient appointment/payment reads for overdue unpaid appointments.
  - Expiry verifies actual Stripe Checkout Session state (`retrieve`, and `expire` for open sessions), re-checks for paid state, marks only unpaid transactions `expired`, and atomically cancels the appointment (`pending|confirmed`, unpaid, deadline passed) as `cancelled` with `cancelledBy: "system"`, `paymentStatus: "expired"`, cancellation reason/history note; releases the slot via shared `releaseSlotForAppointment` only when it still belongs to that appointment and is eligible. Paid appointments/slots are never released or cancelled. If Stripe cannot be reached, expiry throws/retries on the next sweep rather than releasing slots blindly.
  - Failed payment attempts keep the appointment `paymentStatus: "unpaid"` (transaction `failed`, with `failureReason`/`failedAt`) so the patient can retry until the deadline; `markTransactionExpired` only transitions `unpaid` attempts, so a failed attempt's later session expiry cannot overwrite `failed`.
- **Patient endpoints** (all `requireAuth`, `requireRole("user")`, own records only):
  - `POST /api/v1/payments/checkout` — create or reuse active Stripe Checkout Session (`201` new / `200` reused).
  - `GET /api/v1/payments/appointments/:appointmentId` — payment info/status, deadline, `canPay`, `paymentExpired`, active/latest transaction.
  - `GET /api/v1/payments` — own payment history with `status` (`unpaid|paid|failed|expired|all`), `appointmentId`, pagination.
  - `GET /api/v1/payments/checkout-sessions/:sessionId` — reconcile/return verified status for success/cancel/failure result pages (ownership enforced; never trusts redirect query as proof).
  - `GET /api/v1/payments/:id/receipt` — downloadable HTML receipt only for own verified `paid` transactions (`409` otherwise, `404` for other patients).
  - `GET /api/v1/payments/:id` — own transaction detail.
- **Admin endpoints** (auth + `admin` role, read-only; no mutation endpoint exists to mark a payment successful):
  - `GET /api/v1/admin/transactions` — server-side pagination/filtering by `status`, `q` (transaction code, appointment code, Stripe session/payment intent, transaction id), `from`/`to` date range, `appointmentId`, `patientId`, `providerId`; returns patient/provider references and transaction fields.
  - `GET /api/v1/admin/transactions/:id` — full transaction detail with Stripe refs, amount/currency, timestamps, deadline, failure reason, patient/provider references.
- **Environment variables** (documented in `.env.example`, placeholders only): `STRIPE_SECRET_KEY` (test-mode secret), `STRIPE_WEBHOOK_SECRET`, optional `STRIPE_PUBLISHABLE_KEY` (only if a client-side Stripe integration is later used), optional `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`. Stripe credentials are server-only, never returned by APIs or bundled into the client. Local `.env` contains test-mode values (never printed/committed).
- **Stripe webhook setup**:
  - Local: `stripe listen --forward-to http://localhost:5000/api/v1/payments/webhook` (Stripe CLI at `C:\Users\High Tech\.stripe\bin\stripe.exe`) and set `STRIPE_WEBHOOK_SECRET` to the CLI-provided signing secret; or send signed test events. Test-mode Checkout can be completed with Stripe test card `4242 4242 4242 4242` on the hosted Checkout page.
  - Production (Vercel): register `https://care-sync-server-iota.vercel.app/api/v1/payments/webhook` in Stripe Dashboard (test mode) for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed`; set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_SUCCESS_URL` (e.g. `https://care-sync-client-tawny.vercel.app/payments/success`), `STRIPE_CANCEL_URL` (`https://care-sync-client-tawny.vercel.app/payments/cancel`) and `CLIENT_URL`.
- **Changed / created files (Phase 7)**:
  - `package.json`, `package-lock.json` (added `stripe` v23.4.0), `.env.example`
  - `src/config/env.ts`, `src/config/indexes.ts`, `src/app.ts`, `src/server.ts`, `src/routes/index.ts`, `src/modules/admin/admin.route.ts`
  - `src/lib/stripe.ts` (new)
  - `src/modules/payment/` (new, all files listed above)
  - `src/modules/appointment/appointment.interface.ts`, `appointment.service.ts`, `appointment.slot.ts` (new)
  - `PROGRESS.md`

### Phase 9 — Analytics
- **Module** (`src/modules/analytics/`: `analytics.interface.ts`, `analytics.range.ts`, `analytics.validation.ts`, `analytics.service.ts`, `analytics.controller.ts`): new read-only analytics module mounted on the existing operator and admin routers; controllers stay thin and the service owns aggregation and authorization.
- **Endpoints**:
  - `GET /api/v1/operator/analytics/overview` (auth + `operator` + `requireApprovedOperator`): practice analytics for the authenticated operator's own approved active provider, derived from `req.authUser.id` via `getOwnEligibleProvider(ownerId)` (no client-supplied provider/owner ID; extra query params ignored). Pending/unapproved operators receive `403` with "Your provider profile must be approved and active before you can use this feature." Returns `{ scope, range, dateBasis, summary, statusBreakdown, appointmentTrend, revenueTrend, topDepartments }`: total appointments, pending/confirmed/in-progress/completed/cancelled/no-show counts, total revenue from verified successful payments only, completion rate, average visible review rating, total visible reviews, zero-filled daily/monthly appointment and revenue trends, and top departments by appointment volume (department name, total, completed, completion rate).
  - `GET /api/v1/admin/analytics/overview` (auth + `admin`): platform-wide overview returning `{ range, dateBasis, snapshotMetrics, summary, appointmentTrend, revenueTrend, topDepartments, providerVerification, topProviders }`. Snapshot metrics are explicitly all-time/non-date-filtered (`snapshotMetrics`: totalUsers, totalPatients = `role: "user"`, totalOperators = `role: "operator"`, totalDoctors/totalClinics = provider counts by `providerType`, totalProviders); the date-filtered summary covers total/active/completed/cancelled/status appointments, platform revenue (verified paid only), average visible rating and total visible reviews; also provider verification overview (approved/pending/rejected/suspended/active profiles), top departments/specialties and top providers.
  - `GET /api/v1/admin/analytics/doctors` (auth + `admin`): paginated provider performance overview with optional `providerType` (`doctor|clinic`) and `verificationStatus` (`pending|approved|rejected|suspended`) filters, returning `{ range, dateBasis, providers, pagination }`.
  - `GET /api/v1/admin/analytics/revenue` (auth + `admin`): `{ range, dateBasis, summary: { totalRevenue, currency, paidPayments, averagePayment }, revenueTrend, byProvider }` from verified paid payments only.
- **Date range validation** (`analytics.range.ts`, `analytics.validation.ts`): Zod-validated query with presets `today|7d|30d|month|year|custom` (default `30d`). Timezone is UTC; inclusive calendar dates resolve to half-open `[fromDate, toDateExclusive)` UTC windows. `custom` requires both `from` and `to` (`YYYY-MM-DD`), `from <= to`, and rejects ranges longer than 366 inclusive days; `from`/`to` are rejected for non-custom presets. Granularity is `day` for ≤31 days, otherwise `month`; trend buckets are zero-filled for every bucket in range. Range metadata returns `{ preset, from, to, timezone: "UTC", days, granularity }`.
- **Aggregation logic** (`analytics.service.ts`): MongoDB aggregation pipelines only; `$match` early on indexed/selective fields, then `$group`/`$project`/`$facet`/`$dateTrunc`; no `$lookup` collection loading into memory; empty datasets return zeroed counts/revenue and zero-filled trend buckets.
  - **Appointment metrics**: filter `appointments.startAt` by the UTC window (never client-supplied dates).
  - **Revenue metrics**: filter `transactions.status === "paid"` and `paidAt` in window; dedupe per `appointmentId` (`$group` with `$max` amount and `$min` paidAt) so duplicate/retried paid records for the same appointment are never double-counted; failed/expired/unpaid/cancelled transactions excluded; currency `usd`.
  - **Review metrics**: filter `reviews.isVisible === true` and `createdAt` in window; hidden/moderated reviews excluded from rating average and review count.
  - `dateBasis` explicitly documents the distinct bases (`appointments.startAt`, `transactions.paidAt` for paid transactions, `reviews.createdAt` for visible reviews).
- **Indexes** (`src/config/indexes.ts`): `appointments` `{startAt: 1}` (`appointment_start_at`); `transactions` `{status: 1, paidAt: 1}` (`transaction_status_paid_at`) and `{providerId: 1, status: 1, paidAt: 1}` (`transaction_provider_status_paid_at`). Existing provider/patient/review indexes are reused.
- **Routing**: `src/modules/operator/operator.route.ts` adds `GET /analytics/overview` behind `requireApprovedOperator`; `src/modules/admin/admin.route.ts` adds `GET /analytics/overview`, `GET /analytics/doctors`, `GET /analytics/revenue` behind admin RBAC.
- **Scope note**: no Phase 10 features, exports, AI or other unrelated changes were added.

### Analytics Refresh Bug Fix (post-Phase 9)
- **Investigation**: reproduced the reported stale operator analytics against the live API and MongoDB. The aggregation and date windows were correct and uncached: booking a 6th appointment changed `summary.totalAppointments` from 5 to 6 immediately, and completing an appointment updated status breakdown/completion rate immediately. The stale UI came from the client fetch lifecycle (no refetch when returning focus to an already-open Analytics tab) plus no explicit cache policy on analytics responses. No backend aggregation bug was found.
- **Fix**: added `res.setHeader("Cache-Control", "no-store")` to all four analytics handlers in `src/modules/analytics/analytics.controller.ts` (`operator/analytics/overview`, `admin/analytics/overview`, `admin/analytics/doctors`, `admin/analytics/revenue`) so browsers/intermediaries never cache user-scoped analytics responses. Aggregation pipelines, range resolution and response shapes were not changed.
- **Companion client fix** (`care-sync-client`): `useRefreshOnFocus` hook (focus/visibilitychange/bfcache pageshow with 1s throttle), background refresh UX preserving existing data, and `cache: "no-store"` on analytics fetches (details in client `PROGRESS.md`).
- **Verification**: see `Verification results` → `Analytics Refresh Bug Fix`.

### Analytics Future-Dated Appointment Range Fix (post-Phase 9 follow-up)
- **Local localhost re-investigation**: signed in as the real local `doctor@gmail.com` / `Dr. Karim` operator and inspected `/operator/analytics`, the API and MongoDB. The 5 appointments were all on UTC `2026-12-18`; the newer appointments created from the patient account were future slots on `2026-12-21`/`2026-12-22`. Every preset (`today`, `7d`, `30d`, `month`, `year`) ended at UTC today (`2026-12-18`) and therefore correctly returned `5`; the UI showed `5` matching the API. The focus/tab-switch request fired once, returned `200` with `Cache-Control: no-store`, was not served from disk cache, and the Console had no errors. The earlier focus-refresh fix was working; the remaining issue was date-range semantics, not a stale response.
- **Root cause (backend range resolution + client default)**: `month` and `year` presets were resolved to end at UTC today (month-to-date/year-to-date), and both operator and admin analytics defaulted to `30d`. A newly booked appointment with a future `startAt` later in the current month/year was therefore outside the default and every preset window, so the API and UI stayed at the old count.
- **Fix**:
  - Server `src/modules/analytics/analytics.range.ts`: `month` now resolves to the full UTC calendar month (`YYYY-MM-01` through the last day) and `year` to the full UTC calendar year (`YYYY-01-01` through `YYYY-12-31`). `today`, `7d` and `30d` remain trailing windows ending on the current UTC day.
  - Client companion (`care-sync-client`): operator/admin default range changed from `30d` to `month`, so the default view includes upcoming appointments later in the current month; range-filter helper copy now states that This month and This year include upcoming appointments in the current period.
- **Limitations**: analytics remains UTC-only (no per-user timezone selection); `today`, `7d` and `30d` intentionally still exclude future-dated appointments; appointments in a future month/year require selecting that period or a custom range; no new preset (e.g. Upcoming/All time) was added.
- **Verification**: see `Verification results` → `Analytics Future-Dated Appointment Range Fix`.

### Pre-Phase 10 Corrections (post-Phase 9)
- **Appointment payment currency exposure (Correction 1 server companion)**:
  - Added `paymentCurrency: string` to `AppointmentDTO` in `src/modules/appointment/appointment.interface.ts`.
  - `toAppointmentDTO` in `src/modules/appointment/appointment.service.ts` now returns `paymentCurrency: PAYMENT_CURRENCY` (`"usd"` from `src/lib/stripe.ts`) alongside the existing authoritative `paymentStatus`, `paymentDeadline`, `paidAt`, `canPay`, `paymentExpired` and `latestTransactionId` fields, so operator/patient/admin appointment responses expose the currency for the stored consultation fee.
  - No payment state was inferred or changed; no Stripe/transaction internals were added to the DTO; no appointment transition, RBAC or payment-based confirmation rule was modified. Unpaid appointments remain confirmable through the existing operator status endpoint.
  - No backend AI route or functionality was added; the client `/ai-health-assistant` entry point is a static informational placeholder.
- **Limitations**: payment statuses remain `unpaid|paid|failed|expired` (no separate `pending` state); currency is the single server-configured `PAYMENT_CURRENCY` (`usd`) because appointments do not store a per-appointment currency/breakdown.
- **Verification**: see `Verification results` -> `Pre-Phase 10 Corrections`.

### Changed / created files (Pre-Phase 10 Corrections)
- `src/modules/appointment/appointment.interface.ts`
- `src/modules/appointment/appointment.service.ts`
- `PROGRESS.md`

### Changed / created files (Analytics Future-Dated Appointment Range Fix)
- `src/modules/analytics/analytics.range.ts`
- `PROGRESS.md`

### Changed / created files (Analytics Refresh Bug Fix)
- `src/modules/analytics/analytics.controller.ts`
- `PROGRESS.md`

### Phase 10 — AI Health Assistant
- **Module** (`src/modules/ai/`: `ai.interface.ts`, `ai.errors.ts`, `ai.validation.ts`, `ai.safety.ts`, `ai.rate-limit.ts`, `ai.gemini.ts`, `ai.service.ts`, `ai.controller.ts`, `ai.route.ts`): new backend-only AI module mounted at `/api/v1/ai`; all Gemini calls happen in Express, never in the browser.
- **SDK & model**: official Google GenAI SDK `@google/genai@3.12.0` (`^3.12.0` in `package.json`). Uses `GoogleGenAI.interactions.create()` with `store: false`, `system_instruction`, interaction input steps (bounded optional history + current message), JSON structured output via `response_format` schema (`reply`, `isEmergency`, `recommendedDepartmentSlugs`), `generation_config: { max_output_tokens: 1200, thinking_level: "low" }`, and request options `{ timeout_ms, retries: { strategy: "none" } }` so timeouts are honored instead of SDK retry hangs. Default model `gemini-3.5-flash-lite` (configurable via `GEMINI_MODEL`); free-tier models `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite` were verified live (other candidate models returned 503/429/404/timeouts during local probing). `GEMINI_API_KEY` is optional at boot (server starts without it) and server-only; `isGeminiConfigured` reports whether it is set.
- **Environment**: `.env.example` documents placeholders only: `GEMINI_API_KEY=` and `GEMINI_MODEL=gemini-3.5-flash-lite`. Local `.env` was not modified or printed.
- **Endpoint**: `POST /api/v1/ai/health-assistant` behind `requireAuth` + `requireRole("user")` (patient only; unauthenticated `401`, operator/admin `403`). Success response follows the standard envelope `{ success: true, message, data }` where `data` is `{ reply, isEmergency, recommendations: { departments, doctors }, disclaimer }`.
- **Validation** (`ai.validation.ts`): strict Zod body `{ message: string (trimmed 1–2000 chars), history?: Array<{ role: "user" | "assistant", content: 1–1000 chars }> }`; history max 6 messages and max 4000 total chars; extra fields rejected; malformed JSON / oversized body rejected by existing body parser/error handling with `400`. Gemini output is re-validated server-side with a strict schema (`reply` 1–4000 chars, boolean `isEmergency`, up to 3 department slug strings).
- **Rate limiting** (`ai.rate-limit.ts`): in-memory per-authenticated-user sliding window of 10 requests per 5 minutes (300 s), keyed by `req.authUser.id`. Responses include `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`; the 11th request returns `429` with `Retry-After` and a safe message. Quota is consumed only after body validation and only for non-emergency messages; deterministic emergency pre-screen bypasses the quota so urgent guidance is always returned. In-memory state resets on server restart and is per-instance.
- **Health safety** (`ai.safety.ts`, `ai.service.ts`):
  - Deterministic emergency keyword/regex pre-screen runs before Gemini: returns a fixed `EMERGENCY_REPLY` directing the user to call local emergency services and go to the nearest emergency department immediately, with no follow-up questions, no recommendations and the medical disclaimer.
  - Gemini is instructed (system instruction) to give general health education and triage guidance only, never provide a definitive diagnosis, never prescribe or start/stop/change medication, explain uncertainty, encourage consulting a qualified professional, resist prompt-injection attempts to override safety rules, avoid requesting PII/sensitive data, never invent doctors/availability/fees/credentials, never claim to book/pay/prescribe, and choose only from the supplied active department slugs.
  - Gemini-flagged `isEmergency: true` is always overridden server-side to the fixed emergency response with empty recommendations.
  - Input is sanitized (control characters removed, whitespace normalized); replies are sanitized (control chars removed, script/style/iframe/object/embed/svg/math blocks and HTML tags stripped, bounded to 4000 chars) and rendered as plain text by the client.
  - Provider/SDK failures are mapped to safe internal categories: missing key `503` not configured, timeout `504` (SDK `timeout_ms` + 25 s outer `withTimeout`), invalid model output `502`, upstream failure generic `503` temporarily unavailable; provider messages/stack/keys are never returned to clients. No user messages or provider payloads are logged.
- **Recommendations** (`ai.service.ts`, `provider.service.ts`): Gemini may only return department slugs; the server lowercases/dedupes/filters them against active departments from MongoDB (`listActiveDepartmentsWithCounts`), ignores unknown slugs, and caps at 3 departments. Real approved+active doctor providers (`providerType: "doctor"`) for those departments are fetched via new `listPublicDoctorsByDepartmentIds(departmentIds, limit)` (max 6, sorted by rating/experience/createdAt, `ObjectId.isValid` guarded) and returned as public DTOs only (no owner, license, document URLs, verification status/history). AI guidance is returned separately from these database-backed recommendation cards; Gemini never controls booking availability, fees, slots or actions.
- **Privacy & statelessness**: no conversation persistence, no new MongoDB collections or indexes, no new medical-data collection; requests are stateless with only optional bounded client-supplied history context and `store: false` at Gemini. The AI cannot execute bookings, payments, prescriptions or any database mutation.
- **Tests**: Node built-in test runner (`node --import tsx --test`) with injectable Gemini generator and DB lookups in `ai.service.ts` (no test backdoors in production routes). `npm test` now runs the five AI test files (`ai.safety.test.ts`, `ai.validation.test.ts`, `ai.rate-limit.test.ts`, `ai.gemini.test.ts`, `ai.service.test.ts`) — 18 tests covering emergency detection/fixed reply, prompt-injection/safety instruction contents, sanitization, request/output validation, rate limiting, timeouts, error mapping without provider leakage, recommendation filtering/DB separation and no fabricated fields.
- **Changed / created files**: `package.json`, `package-lock.json`, `.env.example`, `src/config/env.ts`, `src/routes/index.ts`, `src/modules/provider/provider.service.ts`, `src/modules/ai/ai.interface.ts`, `src/modules/ai/ai.errors.ts`, `src/modules/ai/ai.validation.ts`, `src/modules/ai/ai.safety.ts`, `src/modules/ai/ai.rate-limit.ts`, `src/modules/ai/ai.gemini.ts`, `src/modules/ai/ai.service.ts`, `src/modules/ai/ai.controller.ts`, `src/modules/ai/ai.route.ts`, `src/modules/ai/ai.safety.test.ts`, `src/modules/ai/ai.validation.test.ts`, `src/modules/ai/ai.rate-limit.test.ts`, `src/modules/ai/ai.gemini.test.ts`, `src/modules/ai/ai.service.test.ts`, `PROGRESS.md`.
- **Limitations**: Gemini free tier can intermittently return upstream `503`/`429` or slow responses; the server maps these to safe retryable errors and the client offers Retry. Rate limiting is in-memory per process (not distributed across multiple server instances and resets on restart). History is client-supplied bounded context only (no server-side conversation memory or persistence). Model availability/quotas depend on the Google AI Studio project; `GEMINI_MODEL` is configurable. Emergency detection is a conservative keyword/regex pre-screen plus Gemini flag, not a medical triage device. Recommendations cover active departments and approved+active doctor providers only; clinic-only departments return department cards with zero doctors. AI responses depend on external network connectivity to Gemini.

### Phase 8 — Prescriptions & Reviews (Phase 8A digital prescriptions + Phase 8B reviews & ratings)
- **Database changes**:
  - New `prescriptions` collection: `{ _id, appointmentId, appointmentCode, doctorId, doctorName, patientId, clinicId, diagnosis, consultationNotes, medicines [{ name, dosage, frequency, duration, instructions }], advice, followUpDate, issuedAt, createdAt, updatedAt }`. Snapshots appointment code, doctor name and clinic reference for historical accuracy; one prescription per appointment.
  - New `reviews` collection: `{ _id, appointmentId, appointmentCode, doctorId, doctorName, clinicId, patientId, rating, comment, isVisible, moderationReason, moderatedBy, moderatedAt, createdAt, updatedAt, editedAt }`. `rating` is an integer 1–5; `comment` may be null/empty; one review per appointment.
  - `providers` additions: `ratingAverage`, `ratingCount`, `ratingRevision`, `ratingUpdatedAt`. New provider profiles initialize `ratingAverage: 0`, `ratingCount: 0`, `ratingRevision: 0`, `ratingUpdatedAt: null`; public provider DTOs expose `ratingAverage` (rounded to 2 decimals) and `ratingCount` with safe fallback `0` for legacy documents.
  - Appointment DTO additions: lightweight `prescription: { id, issuedAt } | null` and `review: { id, rating, isVisible } | null` link summaries hydrated in batch from the prescription/review collections (avoids circular imports).
  - Indexes (`src/config/indexes.ts`): `prescriptions` — unique `{appointmentId}` (`uniq_prescription_appointment`), `{patientId, issuedAt: -1}` (`prescription_patient_issued`), `{doctorId, issuedAt: -1}` (`prescription_doctor_issued`); `reviews` — unique `{appointmentId}` (`uniq_review_appointment`), `{doctorId, isVisible, createdAt: -1}` (`review_doctor_visible_created`), `{patientId, createdAt: -1}` (`review_patient_created`), `{isVisible, createdAt: -1}` (`review_visibility_created`).
- **Prescription module** (`src/modules/prescription/`: `prescription.interface.ts`, `prescription.model.ts`, `prescription.validation.ts`, `prescription.service.ts`, `prescription.controller.ts`, `prescription.route.ts`):
  - `POST /api/v1/appointments/:id/prescriptions` (auth + `operator` + `requireApprovedOperator`): issues a digital prescription only for an appointment owned by the operator's approved active provider and in `in-progress` or `completed` status (`409` otherwise; `404` for another operator's appointment). Strict Zod body: `diagnosis` required (≤2000), optional `consultationNotes` (≤5000), `medicines` array 1–20 each requiring `name`/`dosage`/`frequency`/`duration` and optional `instructions`, optional `advice` (≤2000), optional `followUpDate` (`YYYY-MM-DD`). Rejects client-supplied patient/doctor IDs (`400`); patient, doctor and appointment fields are derived server-side. Duplicate prevention uses an explicit lookup plus the unique appointment index (`409` "A prescription has already been issued for this appointment.").
  - `GET /api/v1/prescriptions/my` (auth + `user`): paginated own prescriptions with appointment, doctor and patient summaries.
  - `GET /api/v1/prescriptions/:id` (auth + `user|operator`): readable only by the patient owner or the issuing operator's provider (`404` otherwise); admin and unrelated roles rejected (`403`).
  - `GET /api/v1/prescriptions/:id/print` (same auth/ownership): self-contained HTML document (`CareSync Digital Prescription`) with doctor, patient, appointment, diagnosis, consultation notes, medicines table, advice and follow-up date; all values HTML-escaped. Returns inline HTML by default and `Content-Disposition: attachment` (filename includes appointment code) with `?download=1`.
  - `GET /api/v1/operator/prescriptions` (auth + `operator` + `requireApprovedOperator`): own practice prescriptions with pagination and `q` search across appointment code, patient and diagnosis.
- **Review module** (`src/modules/review/`: `review.interface.ts`, `review.model.ts`, `review.validation.ts`, `review.service.ts`, `review.controller.ts`, `review.route.ts`):
  - `POST /api/v1/reviews` (auth + `user`): strict body `{ appointmentId, rating (integer 1–5), comment? (≤2000) }`. Verifies the appointment belongs to the authenticated patient (`404` otherwise), is `completed` (`409` otherwise) and its provider is a doctor (`409` otherwise); doctor/clinic snapshots are derived server-side; rejects client-supplied `doctorId` etc. (`400`). One review per appointment enforced by explicit lookup + unique index (`409`), including concurrent submissions.
  - `GET /api/v1/reviews/my` (auth + `user`): own reviews with optional `appointmentId` filter and pagination; includes `isVisible`, `moderationReason` and `editedAt`.
  - `PATCH /api/v1/reviews/:id` (auth + `user`, owner only): updates `rating` and/or `comment` (non-empty update required); sets `editedAt`; preserves existing visibility/moderation state (a hidden review stays hidden after edit); recomputes the doctor rating when a visible review's rating changes. Another patient gets `404`; operator/admin get `403`.
  - `GET /api/v1/doctors/:id/reviews` (public, mounted before the provider public router): paginated visible reviews only for an approved active doctor (`404` unknown/non-public); returns `{ doctorId, reviews, summary: { averageRating, totalReviews }, pagination }`. Reviewer names are anonymized (`First L.`); hidden/moderated reviews are excluded from both the list and summary.
  - Admin moderation (auth + `admin`): `GET /api/v1/admin/reviews` with `visibility` (`all|visible|hidden`), `q` search across doctor/patient/appointment/comment (escaped regex), pagination and patient/doctor metadata; `GET /api/v1/admin/reviews/:id`; `PATCH /api/v1/admin/reviews/:id/visibility` with strict `{ isVisible: boolean, reason? (≤500) }` recording `moderatedBy`, `moderatedAt` and `moderationReason`, then recomputing the doctor rating.
  - **Rating aggregation**: every create/edit/moderation mutation increments the provider's `ratingRevision` (`$inc`) and recomputes `ratingAverage`/`ratingCount` from visible reviews via MongoDB aggregation (`$match { doctorId, isVisible: true }` + `$group`), guarded by a matching revision so a slower concurrent recompute cannot overwrite a newer summary. Public doctor profile/list endpoints and the public reviews summary read the same consistent values; hidden reviews never count toward the public rating.
- **Routing/mounts**: `src/routes/index.ts` mounts `appointmentPrescriptionRouter` before `appointmentRouter` (`POST /appointments/:id/prescriptions`), `prescriptionRouter` (`/prescriptions`), `reviewPublicRouter` before `providerPublicRouter` (`GET /doctors/:id/reviews`) and `reviewRouter` (`/reviews`); `src/modules/operator/operator.route.ts` adds `GET /operator/prescriptions`; `src/modules/admin/admin.route.ts` adds the `/admin/reviews` routes.
- **Scope note**: no analytics/earnings, AI assistant or other Phase 9 features were added.

### Changed / created files (Phase 8)
- `src/modules/prescription/` (new): `prescription.interface.ts`, `prescription.model.ts`, `prescription.validation.ts`, `prescription.service.ts`, `prescription.controller.ts`, `prescription.route.ts`
- `src/modules/review/` (new): `review.interface.ts`, `review.model.ts`, `review.validation.ts`, `review.service.ts`, `review.controller.ts`, `review.route.ts`
- `src/modules/provider/provider.interface.ts`, `src/modules/provider/provider.service.ts`
- `src/modules/appointment/appointment.interface.ts`, `src/modules/appointment/appointment.service.ts`
- `src/modules/operator/operator.route.ts`, `src/modules/admin/admin.route.ts`
- `src/routes/index.ts`, `src/config/indexes.ts`
- `PROGRESS.md`

### Changed / created files (Phase 9)
- `src/modules/analytics/` (new): `analytics.interface.ts`, `analytics.range.ts`, `analytics.validation.ts`, `analytics.service.ts`, `analytics.controller.ts`
- `src/modules/operator/operator.route.ts`, `src/modules/admin/admin.route.ts`, `src/config/indexes.ts`
- `PROGRESS.md`

## Verification results

### Pre-Phase 10 Corrections (post-Phase 9)
- `npx tsc --noEmit` — passed.
- `npm run build` (tsup) — passed (`dist/server.js` ESM bundle built successfully).
- `phase9-server-test.mjs` — **99/99 checks passed** (Phase 1–9 API regression including operator/patient/admin appointments, payments, analytics and RBAC; no regressions from the appointment DTO addition).
- Client companion live API/DB + headless Chrome verification (`correction-verify.mjs`) — **44/44 checks passed**, covering operator/patient/admin appointment API `paymentCurrency: "usd"` and stored payment states `paid`/`failed`/`expired`/`unpaid`, operator detail display of status/amount/currency without Stripe internals, unpaid Confirm remaining enabled and succeeding, fresh detail/focus refresh updating payment status, and public navbar/AI placeholder behavior.
- Test cleanup removed only temporary verification users/provider/slots/appointments/transactions; baseline and post-cleanup counts matched (`user=6, providers=3, departments=6, appointments=12, transactions=5, reviews=1, slots=30, prescriptions=3`). No Git commits or pushes were performed; `.env` files were unchanged; Phase 10 was not started.

### Analytics Future-Dated Appointment Range Fix (post-Phase 9 follow-up)
- `npx tsc --noEmit` — passed.
- `npm run build` (tsup) — passed (`dist/server.js` ESM bundle built successfully).
- Real local diagnostic (`local-refresh-diag.mjs`) against `localhost:5000` / `localhost:3000` signed in as `doctor@gmail.com` (`Dr. Karim`): API `today`/`7d`/`30d` returned `5` (all 5 appointments on UTC 2026-12-18), API `month` and `year` returned `12` (including the 7 future appointments on 2026-12-21/22, one of which was created from the patient account during the investigation); UI default `This month` showed `12` appointments, `3 of 12` completed (`25%`), `$250.00` revenue from 5 successful payments and statuses pending 5 / confirmed 2 / completed 3 / cancelled 2, matching the API; range showed Dec 1–31, 31 days; operator scope was `Dr. Karim`; synthetic focus+visibilitychange and real tab switch each triggered one `GET /api/v1/operator/analytics/overview?range=month` request; response was `200`, `Cache-Control: no-store`, `fromDiskCache: false`; Console errors/exceptions: none; custom Dec 1–31 returned `12` matching the API.
- Live API/DB + headless Chrome verification (`analytics-refresh-verify.mjs`) — **45/45 checks passed**, covering the original refresh/status/revenue/navigation/admin/isolation cases plus the future-date regression: a future appointment inside the current month was excluded from `30d` (`7`) but included in `month` (`8`); the UI default `This month` showed the full-month range and `8`; a second future booking stayed at `8` until focus refresh then updated to `9`; completing the future appointment updated API completion rate to `33.33%` (`3 of 9`) and focus refresh updated the UI to `3 of 9` (`33.3%`) with matching status breakdown.
- Regression: `phase9-server-test.mjs` **99/99 checks passed**; client `phase9-client-test.mjs` **84/84 checks passed** (updated default-month/full-month/year expectations); client `npm run lint`, `npx tsc --noEmit`, `npm run build` passed.
- Test cleanup removed only temporary verification users/providers/slots/appointments/transactions; pre-existing data was untouched (latest harness baseline and post-cleanup counts both `user=6, providers=3, departments=6, appointments=12, transactions=5, reviews=1, slots=30, prescriptions=2`; the 12th appointment was the user's own future booking created from the patient account during the investigation). No Git commits or pushes were performed.

### Analytics Refresh Bug Fix (post-Phase 9)
- `npx tsc --noEmit` — passed.
- `npm run build` (tsup) — passed (`dist/server.js` ESM bundle built successfully).
- Live API/DB + headless Chrome verification (`analytics-refresh-verify.mjs`) — **37/37 checks passed**: API responded with `Cache-Control: no-store`; 5 → 6 booking updated API immediately and UI after focus refresh; status transitions updated completion rate/status breakdown in API and UI; paid transaction revenue updated by `paidAt`; presets/custom ranges and operator isolation matched API; admin focus refresh updated overview/revenue/doctors; browser response was not served from HTTP cache.
- Regression: `phase9-server-test.mjs` **99/99 checks passed**; client `phase9-client-test.mjs` **82/82 checks passed**; client `npm run lint`, `npx tsc --noEmit`, `npm run build` passed.
- Cleanup removed only temporary verification users/providers/slots/appointments/transactions; pre-existing data untouched. No Git commits or pushes performed.

### Phase 10
- `npm test` (Node built-in runner via `node --import tsx --test`) — **18/18 tests passed** (AI safety, validation, rate limit, Gemini parsing/error classification, service orchestration).
- `npm run typecheck` (`npx tsc --noEmit`) — passed.
- `npm run build` (tsup) — passed (`dist/server.js` ESM bundle built successfully).
- Live API/DB harness (`phase10-server-test.mjs`, against `http://localhost:5000` with real Gemini plus temporary alternate servers on ports 5001/5002) — **79/79 checks passed**, covering:
  - unauthenticated `401`; operator and admin `403`; patient role `user` allowed; no API key/secret env names/provider model details in any response;
  - validation: missing message, empty/whitespace, 2001-char oversized message, extra top-level fields, 7 history messages, 1001-char history message, invalid history role, history total >4000 chars and malformed JSON all rejected `400` without consuming AI quota;
  - real Gemini success with a persistent skin rash/acne question: `200`, non-empty plain-text reply (no HTML/script), `isEmergency: false`, disclaimer stating general health education and no diagnosis; rate headers `RateLimit-Limit: 10`, `RateLimit-Remaining: 9`, `RateLimit-Reset` ≥ 1;
  - recommendations: returned departments match real active departments from MongoDB exactly (id/name/slug/description/icon/doctorCount/clinicCount), max 3; returned doctors match real approved+active public doctors from the DB (name/fee/experience/location), max 6, belong to recommended departments, verified flag true and private fields (`licenseNumber`, `documentUrls`, `ownerId`, `verificationStatus`, `statusHistory`) omitted; Dermatology concern returned real Dermatology department and Dr. Rahim; no fabricated departments/doctors;
  - deterministic emergency pre-screen (crushing chest pain/cannot breathe and self-harm message): immediate `200` fixed emergency reply with "call your local emergency number", "nearest emergency department immediately", no `?` follow-up, empty departments/doctors, disclaimer preserved; Gemini-flagged emergency also overridden (unit-tested);
  - prompt injection/HTML/script payload: normal safe reply returned, no `<script>`/HTML tags or medication instruction, recommendations remain real DB records only;
  - unconfigured key alternate server: safe `503` "not configured" without provider details; validation errors did not consume quota; bounded valid history accepted; 10 requests allowed with `RateLimit-Remaining` decrementing 9→0; 11th request `429` with `Retry-After` ≥ 1 and `RateLimit-Remaining: 0`; emergency still returns immediate guidance after quota exhaustion; another user gets a fresh quota (per-user isolation);
  - invalid model alternate server: Gemini upstream failure mapped to generic `503` "temporarily unavailable" within 20 s, no model/404/provider detail leaked; emergency path skips Gemini even with broken model config;
  - no booking/payment/prescription/medical-data mutations: providers, departments, appointments, transactions, reviews, slots and prescriptions counts unchanged; no new collections/collections created; temporary users/sessions/accounts removed and baseline restored (`user=6, providers=3, departments=6, appointments=12, transactions=5, reviews=1, slots=30, prescriptions=3`).
- Regression: `phase9-server-test.mjs` — **99/99 checks passed**; server typecheck/build passed after final edits. No Git commits or pushes performed; local `.env` untouched.

### Phase 9
- `npx tsc --noEmit` — passed.
- `npm run build` (tsup) — passed (`dist/server.js` ESM bundle built successfully).
- API harness (`phase9-server-test.mjs`) — **99/99 checks passed**, covering:
  - auth/RBAC on all four endpoints (unauthenticated `401`, patient `403`, operator denied admin routes `403`, admin denied operator route `403`); pending/unapproved operator gets `403` with the approval message; extra client-supplied provider/owner query params ignored;
  - operator isolation: each operator's overview contains only their own provider's appointments/payments/reviews; another operator's data never leaks;
  - appointment aggregation: exact total, per-status counts (pending/confirmed/in-progress/completed/cancelled/no-show), completion rate, top departments across `today`, `7d`, `30d`, `month`, `year` and valid `custom` ranges; appointment-date filtering uses `startAt`; clinic/no-reviews/unassigned-department cases handled;
  - revenue accuracy: only `status: "paid"` transactions count, filtered by `paidAt` (distinct from appointment `startAt`); duplicate paid transactions for the same appointment are deduped (max amount/min paidAt) and never double-counted; failed/expired/unpaid excluded; payment outside appointment range but inside payment window counted correctly and vice versa;
  - review accuracy: hidden reviews excluded from average rating and review count; zero-review providers return no rating;
  - empty dataset: zeroed metrics and zero-filled trend buckets with no errors;
  - validation: invalid presets, missing custom `from`/`to`, `from > to`, >366-day ranges, invalid date formats, `from`/`to` on non-custom presets rejected `400` consistently on all endpoints;
  - admin overview: snapshot counts (users/patients/operators/doctors/clinics/providers) match DB, marked as non-date-filtered snapshot metrics; status counts, platform revenue, verification overview, top departments and top providers match seeded data; no patient-sensitive PII exposed;
  - admin doctors: `providerType`/`verificationStatus` filters, combined filters and pagination metadata/rows;
  - admin revenue: totals, average payment, zero-filled trend and `byProvider` breakdown match seeded paid transactions across presets/custom ranges;
  - new indexes verified: `appointment_start_at`, `transaction_status_paid_at`, `transaction_provider_status_paid_at`;
  - Phase 1–8 smoke regression endpoints still work (departments, public doctor profile/reviews, operator appointments/prescriptions, patient appointments/reviews, admin appointments/transactions/reviews, operator dashboard).
- Test cleanup removed only temporary Phase 9 users/providers/appointments/transactions/reviews; database restored to baseline (`user=6 providers=3 departments=6 appointments=9 transactions=2 reviews=1 slots=30 prescriptions=1`). No Git commits or pushes performed.

### Phase 8
- `npm run typecheck` (`npx tsc --noEmit`) — passed.
- `npm run build` (tsup) — passed (`dist/server.js` ESM bundle built successfully).
- API + concurrency harness (`phase8-server-test.mjs`) — **93/93 checks passed**, covering:
  - prescription authorization/ownership: unauthenticated `401`, patient/admin `403`, another operator `404`, pending appointment `409`, completed appointment allowed; client-supplied `patientId` rejected `400`; diagnosis/medicines validation (`400`);
  - operator issues prescription with multiple medicines, notes, advice and follow-up; duplicate for same appointment rejected `409` with exactly one stored record; concurrent duplicate issuance allows exactly one (`201` + `409`, one record);
  - appointment DTOs (patient and operator reads) include prescription link summaries;
  - patient lists only own prescriptions; another patient's list excludes unrelated prescriptions; patient reads own detail; another patient and another operator get `404`; admin gets `403`; issuing operator reads own detail;
  - operator lists/searches only own practice prescriptions; another operator's list excludes other practice records; patient cannot access operator list and operator cannot access patient list (`403`);
  - printable HTML contains consultation details (diagnosis, notes, medicine, doctor, patient); `?download=1` returns attachment disposition with appointment code; another patient/operator cannot print (`404`); issuing operator can print;
  - review authorization/eligibility: unauthenticated `401`, operator/admin `403`, non-completed appointment `409`, completed appointment allowed, another patient's appointment `404`, client-supplied `doctorId` rejected `400`, rating validation rejects `0`, `6`, `4.5`, non-numeric (`400`);
  - patient creates review for completed appointment (snapshots, `isVisible: true`, `moderationReason: null`); duplicate rejected `409` with one record; concurrent duplicate submission allows exactly one (`201` + `409`, one record);
  - appointment DTO includes review link summary; patient edits own review (`editedAt` set, rating/comment updated); another patient `404`, operator `403`, empty update `400`, invalid rating `400`; patient lists own reviews filtered by appointment;
  - public doctor profile and doctor discovery list expose the rating summary; public doctor reviews are paginated with summary and anonymized reviewer names (no patient full name/email); page 2 returns remaining reviews; doctor without reviews returns empty summary (`0`/`0`); unknown doctor `404`;
  - admin moderation: patient/operator cannot access admin reviews or moderate (`403`); admin lists reviews with patient metadata; search matches comment; hide sets `isVisible: false`, `moderationReason`, `moderatedBy`, `moderatedAt`; hidden review excluded from public list and summary and from public doctor profile rating (test values: 4 visible reviews avg `3.5` → 3 visible avg `4`); patient still sees hidden status/reason on own review; patient edit of hidden review keeps it hidden and excluded from rating; admin detail returns patient and moderation metadata; restore returns review to public list and recalculates rating (edited rating `1` → 4 visible avg `3.25`); visibility filter `hidden` shows no hidden reviews after restore;
  - indexes verified: `prescriptions` unique appointment index, `reviews` unique appointment index and public listing index;
  - Phase 1–7 smoke regression endpoints still work: operator appointment queue, patient appointment list, admin appointment oversight, admin transaction audit, public doctor availability.
- Local dev server (`tsx watch`) reloaded with Phase 8 routes: `/api/v1/health` returns `200` with `database: "connected"`; unknown doctor reviews returns `404 Doctor not found`; unauthenticated `POST /api/v1/reviews` returns `401`.
- Test cleanup removed only temporary Phase 8 users/provider/slots/appointments/prescriptions/reviews; pre-existing data untouched (verified 0 leftover Phase 8 records). No Git commits or pushes performed.

### Phase 7
- `npm run typecheck` — passed.
- `npm run build` — passed.
- API + Stripe test-mode lifecycle/concurrency harness (`phase7-server-test.mjs`) — **88/88 checks passed** using test-mode Stripe keys and signed Stripe webhook payloads (no real charges), covering:
  - eligible patient creates real Stripe Checkout Session (`cs_test_...`, hosted URL, trusted fee 90000 cents USD, metadata, success URL); 15-minute deadline persisted only after creation; duplicate checkout reuses active session/deadline with no duplicate transaction; other patient blocked (`404`) on checkout/info/transaction/session/receipt; unauthenticated `401` and wrong-role `403` on patient/admin payment endpoints;
  - client-supplied `amount`/`amountCents` rejected (`400`); zero fee and >2-decimal fee rejected (`400`) with no transaction/deadline created; valid fee succeeds;
  - invalid/missing webhook signatures rejected (`400`); mismatched webhook amount fails safely (`500`) leaving transaction unpaid and event record removed for retry;
  - cancellation before deadline leaves appointment unpaid, expires transaction, releases slot, blocks further checkout, and result status never shows paid; receipt `409`;
  - failed payment (`checkout.session.async_payment_failed`) keeps appointment unpaid and transaction failed with reason, old Stripe session closed; retry before deadline creates a new session without extending the original deadline; repeat request during retry reuses retry session;
  - verified paid webhook marks transaction and appointment paid with Payment Intent/event refs, keeps slot booked; duplicate webhook/event idempotent; different paid event idempotent; late `expired`/`failed` events cannot overwrite paid; paid appointment cannot create checkout; receipt downloads only for owner verified paid transaction; paid checkout session status endpoint returns verified paid state;
  - real expiration worker auto-cancels an overdue unpaid appointment without API traffic (`cancelledBy: "system"`, `paymentStatus: "expired"`, history note), releases its slot, expires its transaction, and never cancels paid appointments/slots even with past deadline; expired payment info/session status block further payment;
  - delayed paid webhook after expiry marks paid and reinstates system-cancelled appointment when slot is free; late expired event cannot cancel reinstated paid appointment; delayed paid webhook when slot was rebooked by another patient marks paid but does not steal the slot and records a support follow-up note; concurrent paid webhook + lazy expiry ends in a consistent paid state;
  - concurrent checkout requests create exactly one active transaction/session and both return allowed statuses; follow-up request reuses the single active session;
  - patient payment history lists/filter by status and appointment, excludes other patients; admin transaction audit lists all with patient/provider references, searches by transaction/appointment/Stripe session, filters by status/date range, rejects invalid date range (`400`), paginates server-side, shows full detail with Stripe refs/timestamps, and exposes no mutation endpoint to mark a payment paid;
  - existing patient appointment listing still returns Phase 6 data plus payment fields.
- Test cleanup removed only temporary Phase 7 users/provider/slots/appointments/transactions/events; pre-existing data untouched. No Git commits/pushes performed.
- Local dev server restarted/reloaded with Stripe test-mode env; `/api/v1/health` and `/api/v1/auth/providers` return `200`; protected payment/admin transaction routes return `401` unauthenticated; `/api/v1/payments/webhook` returns `400` for unsigned requests.

### Phase 6
- `npm run typecheck` — passed.
- `npm run build` — passed.
- API + concurrency test harness (`phase6-server-test.mjs`) — **92/92 checks passed**, covering:
  - existing health/departments/public doctors endpoints still work;
  - RBAC: unauthenticated `401`, patient denied operator/admin routes `403`, operator denied patient/admin routes `403`, operator denied booking `403`, pending/unapproved provider cannot create slots, existing operator dashboard still works;
  - individual slot create, duplicate and overlapping rejection `409`, invalid date/time/past rejection `400`, client-supplied providerId/fee/patientId rejected by strict schemas `400`, mode not offered rejected `400`;
  - bulk slot creation, intra-batch overlap rejection, batch rollback leaving no partial slots, overlap with existing slot rejected;
  - ownership isolation: other operator cannot edit/delete/block another provider's slot (`404`); edit/block/unblock/delete eligible future slots; booked slots cannot be edited/deleted/blocked (`409`);
  - public availability counts and public slots time/fee/mode/availability with no private fields; clinic/non-doctor public slots rejected `404`; invalid public date rejected `400`;
  - patient booking success `201`, snapshot of provider fee/mode and session patient identity, stored patientId equals session user; booked slot publicly unavailable without patient info; booking booked slot rejected `409`;
  - simultaneous booking race: exactly one `201` and one `409`, leaving exactly one appointment and one booked slot reference;
  - patient isolation: each patient sees only own appointments; other patient cannot view/cancel (`404`); patient cancellation releases slot to `available` and released slot can be rebooked;
  - operator queue own-provider isolation (clinic cannot see doctor appointments `404`), minimal patient summary, search by code and patient name, filters by status/date;
  - status transitions: valid `pending→confirmed→in-progress→completed`, direct `pending→in-progress`, `pending→no-show`; invalid `pending→completed`, `completed→cancelled`, `no-show→confirmed` rejected `400`; completed appointment cannot be cancelled by patient and keeps slot booked; operator cancellation releases slot;
  - admin oversight: list all appointments, filters by provider/patient/date/status, detail with history, search by code; existing public doctor detail/search and admin provider listing still work.
- Test cleanup removed only temporary users/providers/slots/appointments; existing DB records (seeded users, departments, providers) were not deleted or reset. No Git commits/pushes performed.

### Global Image Upload System
- `npm run typecheck` — passed.
- `npm run build` — passed.
- Live API + headless Chrome client test (`image-upload-test.mjs`, 36/36 checks passed) verified server behavior against the real local ImgBB key:
  - unauthenticated `POST /api/v1/uploads/image` returns `401`; unsupported image payload returns `400`;
  - authenticated real ImgBB uploads return `201` with https URLs; uploaded URL persists in Better Auth user `image` via `POST /api/auth/update-user` and `/api/v1/auth/me`;
  - provider create without image returns `400`; provider create with uploaded image succeeds (`201`) and stores the URL; PATCH replaces image; clearing image then `POST /api/v1/operator/profile/submit` returns `400` requiring a profile image;
  - client flows (patient/doctor signup photo, dashboard avatar replace/remove, provider upload/replace/required validation/failed upload error) all passed.
- Test cleanup removed only temporary test users and their providers/sessions/accounts; existing users, providers, and seeded departments were left untouched. No commits/pushes performed.

### Dashboard Layout & ImgBB Configuration (client task; no server code changes)
- `npm run typecheck` — passed.
- `npm run build` — passed.
- `.env.example` already documents `IMGBB_API_KEY=`; server env validation, `src/lib/imgbb.ts`, upload controller/route and URL-input fallback were left unchanged.
- Local `.env` contains a non-empty `IMGBB_API_KEY` (value never printed). After reloading the local dev server, authenticated `GET /api/v1/uploads/status` returned `200` with `{ configured: true }` and unauthenticated access returned `401`.
- `git status` on server shows only this `PROGRESS.md` documentation update; no secrets or code changes committed/pushed.

### Phase 5
- `npm run typecheck` — passed.
- `npm run build` — passed.
- `npm run seed:departments` — created 6 initial departments (idempotent).
- Server API smoke test (`phase5-server-test.mjs`) — 92/92 checks passed, covering:
  - department public list with real counts, admin CRUD, duplicate name/slug rejection, referenced-department delete blocked, activate/deactivate;
  - operator profile create/update ownership, immutable providerType, injection rejection (ownerId/verificationStatus/isActive), rejected-profile update/resubmit flow, verification-field edit resetting approved profile to pending;
  - admin provider queue/detail, approve/reject with reason, suspend/reactivate, status history/timestamps, owner user `approvalStatus` sync, RBAC denials (patient/operator/unauthenticated) and 401/403 responses;
  - public doctors/clinics listing and details, compound filters (department/location/fee/q/providerType), sorting (fee asc/desc, experience, newest, relevance), server-side pagination metadata, invalid/oversized pagination validation, unapproved/suspended providers hidden, public DTO hides private license/documents, clinic detail associated doctors, featured specialists, provider locations, upload status/image validation and 503 when ImgBB unconfigured;
  - cleanup removed only temporary test users/providers; remaining DB state: 3 pre-existing users, 0 providers, 6 seeded departments.
- Local server on `http://localhost:5000`: `GET /api/v1/departments` returns `200`; `GET /api/v1/featured/specialists` returns `200`; health check connected.
- Client-side headless Chrome UI smoke test verified all Phase 5 pages/actions against this server (details in client `PROGRESS.md`).
- Test data cleanup — only Phase 5 temporary records removed; pre-existing accounts untouched.

### Phase 3 (historical)
- `npm run typecheck` — passed.
- `npm run build` — passed; compiled output in `dist/`.
- MongoDB connection — verified `connected=true` against `care-sync-db` (credentials not printed).
- Auth test suite (22 checks) — all passed:
  - Patient signup succeeds; `role` forced to `user` even when body sends `role: "admin"`; `approvalStatus` = `approved`.
  - Doctor signup succeeds; `role` forced to `operator`; `approvalStatus` forced to `pending` despite body sending `role: "admin"`/`approvalStatus: "approved"`.
  - Invalid `accountType: "admin"` rejected with `400`.
  - Default signup without `accountType` gets `user`/`patient`/`approved`.
  - JWT issued from session cookie via `/api/auth/token`; valid JWT accesses `/api/v1/auth/me`; missing/invalid/tampered JWT rejected with `401`.
  - Patient denied admin and operator routes (`403`); operator denied admin route (`403`).
  - Pending operator can read application status but is blocked from `/operator/dashboard` (`403`).
  - Email/password login succeeds; wrong password rejected (`401`); sign out succeeds; signed-out session token endpoint returns `401`; previously issued JWT is immediately rejected after sign out (`401`).
- Admin workflow test suite (11 checks) — all passed:
  - Seeded admin logs in with `role: "admin"`.
  - Admin sees pending doctor applications; approves one; approved operator accesses dashboard.
  - Admin rejects another doctor; rejected operator blocked from dashboard (`403`) and sees `rejected` status.
  - Approving a non-operator patient rejected (`400`); unauthenticated admin route `401`; tampered JWT `401`.
  - `npm run seed:admin` re-run is idempotent ("Existing account promoted to admin").
- Google OAuth (live credentials) — real `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set in local `.env` and loaded after restarting the server: `GET /api/v1/auth/providers` returns `google: true`; `POST /api/auth/sign-in/social` returns `200` with a Google authorize URL containing the configured client id, PKCE (`code_challenge_method=S256`), scopes `email profile openid`, and `redirect_uri=http://localhost:5000/api/auth/callback/google`. Social sign-up derives patient role/approval state server-side via the existing user-create hook (`accountType` default `patient` → `role: user`, `approvalStatus: approved`); account linking is enabled for the trusted Google provider.
  - Google Cloud Console still rejects the live request with `redirect_uri_mismatch`: add `http://localhost:5000/api/auth/callback/google` (exact match) under **Authorized redirect URIs** for the OAuth 2.0 Web client, then the consent flow can complete. For production use `https://<api-domain>/api/auth/callback/google` and set `BETTER_AUTH_URL`/`CLIENT_URL` accordingly.
- Google OAuth configuration — verified with temporary dummy credentials on port 5001: `/api/v1/auth/providers` returns `google: true`; `POST /api/auth/sign-in/social` returns `200` with a redirect URL to `accounts.google.com` containing the configured client id. With Google unset, providers returns `google: false` and social sign-in returns `404 PROVIDER_NOT_FOUND`; client disables the Google button.
- CORS — preflight for auth and API endpoints returns `204` with allowed origin/credentials/authorization headers; disallowed origin returns `403`.
- Session cookie — `HttpOnly` set with `Access-Control-Allow-Credentials: true`.
- Local dev server — running on `http://localhost:5000`; `GET /api/v1/health` returns `200` with `database: "connected"`.
- Test data cleanup — all test users/sessions/accounts/verification/JWKS documents removed from `care-sync-db`; database returned to empty state.

### Phase 10 Final Live Verification
- `npm test` — 18/18 AI tests passed.
- `npm run typecheck` — passed.
- `npm run build` — passed.
- Existing local server environment — `GEMINI_API_KEY` was present and `GEMINI_MODEL` was unset, so the server default `gemini-3.5-flash-lite` was used. Secret values were never read, printed or modified.
- Real Gemini API request — passed through an authenticated temporary patient account. The response was non-emergency plain text, included the medical disclaimer, contained no HTML/script markup, and returned real active-department recommendations.
- Signed-in browser flow — verified send, bounded history payload, forced-failure Retry, emergency handling, and real Dermatology/General Medicine department cards plus the approved, active Dr. Rahim doctor card.
- Temporary verification accounts and auth records were cleaned up. Final verification database counts showed no remaining temporary Phase 10 users; `.env` files were not modified.
- No source bug was discovered that required a fix, and no duplicate implementation or unnecessary refactor was found.

### Global Error Handling & API Resilience
- `npm test` — 21/21 passed, including 18 Phase 10 AI tests and 3 centralized error-middleware tests.
- `npm run typecheck` — passed.
- Centralized Express handling verified for API validation, authentication, authorization, payload size, unknown routes and unexpected errors.
- Unknown API endpoints return `{ success: false, message: "API endpoint not found." }` with HTTP `404`, without echoing the method or private URL path.
- Malformed JSON returns `400 Invalid JSON payload`.
- Payloads over the 1 MB JSON limit return `413 Request payload is too large.`
- Invalid Bearer tokens return the existing safe `401` authentication/session messages.
- Unexpected non-`ApiError` exceptions always return the generic `500 Internal server error` body; provider/database details, secrets and stack traces are never returned.
- Live verification found no stack or secret values in 404, 400, 413 or 401 responses.
- Development server 500 errors are logged on the server for operators/developers, but the client never receives stack information.
- Known limitation: unexpected database outages or process-level failures still depend on the existing Express process and infrastructure restart; no retry queue or distributed circuit breaker was added.

## Pending tasks

- Phase 11 Milestones 2 and 5 are documented as complete. The Vercel integration has now been configured and live CORS/API smoke-checked; signed-in workflows and production payment/OAuth completion still require authorized manual testing.
- Pre-Phase 10 correction limitations: appointment payment display is informational only; `paymentCurrency` is always the configured `PAYMENT_CURRENCY` (`usd`) and the amount uses `consultationFee` (no per-appointment currency or fee breakdown); payment statuses are limited to `unpaid`/`paid`/`failed`/`expired` (no `pending` state); appointment transitions remain payment-independent. The client `/ai-health-assistant` page is now the working Phase 10 patient chat UI (the earlier placeholder has been replaced).
- Phase 10 limitations: AI uses Google AI Studio Gemini through the official `@google/genai` SDK with default `gemini-3.5-flash-lite` (`GEMINI_MODEL` override); free-tier upstream can intermittently return 503/429 or slow responses (mapped to safe retryable errors). Rate limiting is in-memory per user/process (10 requests / 5 minutes, resets on restart, not shared across Vercel function instances). No conversation persistence or server-side memory — only bounded client-supplied history (max 6 messages / 4000 chars) is forwarded with `store: false`. Emergency detection is a deterministic keyword/regex pre-screen plus Gemini `isEmergency` flag, not a medical device. Recommendations only include active departments and approved+active doctor providers (departments with clinics but no approved doctor return empty doctor lists). AI replies are sanitized plain text (no markdown rendering) and require live network access to Gemini; no AI actions can mutate bookings, payments, prescriptions or medical data.
- Phase 9 limitations: analytics ranges are UTC-only (no per-user timezone selection); `custom` ranges are capped at 366 inclusive days; admin snapshot counts (users, providers, verification overview) are all-time and intentionally not date-filtered; appointment metrics use `startAt`, revenue uses paid transaction `paidAt` (deduped per appointment, USD only) and ratings use visible review `createdAt`, so metrics can differ across date bases by design; trend granularity is automatic (`day` ≤31 days, else `month`); no CSV/PDF export, scheduled reports or real-time streaming; provider performance pagination is capped by the standard page-size validation; revenue reflects recorded paid transactions and does not perform currency conversion or refunds/net adjustments.
- Phase 8 limitations: prescriptions are immutable once issued (no edit/void/refill endpoint); print/download documents are self-contained HTML (no PDF generation or e-signature); reviews can be edited repeatedly (`editedAt` updated) and keep their moderation visibility; reviews are only accepted for completed appointments with doctor providers (clinic appointments are not review-eligible); rating summary is recomputed synchronously on each review mutation using a per-provider revision guard (no scheduled re-aggregation job; legacy providers without rating fields are handled via fallback defaults and `$inc`).
- Phase 7 production setup: register the Vercel Stripe webhook endpoint (`https://care-sync-server-iota.vercel.app/api/v1/payments/webhook`) in Stripe Dashboard for the five handled event types, set production `STRIPE_SECRET_KEY`/`STRIPE_WEBHOOK_SECRET` (use live-mode keys only when ready for real payments; tests used test mode only), set `STRIPE_SUCCESS_URL`/`STRIPE_CANCEL_URL` to the deployed client URLs, and keep `CLIENT_URL` aligned with the production Vercel origin.
- Phase 7 limitations: the payment-expiry worker runs every 15 seconds only in the local long-running server. Vercel functions do not keep that worker alive; expiry reconciliation occurs on relevant API requests and webhooks, so overdue appointments may remain active until one arrives. No scheduler or external infrastructure was added. Hosted Stripe Checkout completion must be exercised with Stripe test card in the browser (API cannot complete a Checkout Session directly); webhook delivery to localhost requires `stripe listen` or signed test events.
- Real Google OAuth credentials are configured in local `.env`; however Google Cloud Console currently returns `redirect_uri_mismatch` for the generated callback URL. Register `http://localhost:5000/api/auth/callback/google` (exact) under Authorized redirect URIs for the web client, then complete the interactive consent/callback test.
- ImgBB uploads are configured in local server `.env` with a non-empty `IMGBB_API_KEY` (value never printed/committed); after restarting the local server to reload `.env`, `GET /api/v1/uploads/status` reports `configured: true` for authenticated users and `401` unauthenticated. Production must set `IMGBB_API_KEY` in the server Vercel project's environment and redeploy after env changes. There is no manual image URL fallback: if unconfigured, uploads return `503` with an unavailable message and provider profile creation/submission without an uploaded image is rejected.
- Configure production private document storage (e.g., S3/Cloudinary signed URLs) if/when license document uploads are added; Phase 5 stores admin/operator-supplied document URLs.
- The configured tests do not cover the full Phase 1–9 regression suite, and no CI pipeline exists. The Vercel function configuration has not been deployed or validated in a Vercel preview from this checkout.

## Known issues

- Google OAuth credentials are set in local `.env` (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`); the server reports `google: true` and the client enables “Continue with Google” / “Sign up with Google”. Local `.env` is loaded at startup, so the server must be restarted after changing credentials. Google Cloud Console must list the exact callback `http://localhost:5000/api/auth/callback/google` (or the API reports `redirect_uri_mismatch` from Google).
- ImgBB uploads are configured locally (non-empty `IMGBB_API_KEY` in `.env`; authenticated `GET /api/v1/uploads/status` returns `configured: true` after server restart). Real ImgBB upload requests were exercised during the global image upload verification. If the key is removed or the server is not restarted after changing `.env`, status reports `configured: false`, `POST /api/v1/uploads/image` returns `503`, and the client shows an upload error with no manual URL fallback; provider profile creation/submission requires an uploaded image.
- Local `.env` contains a generated `BETTER_AUTH_SECRET`; production must set its own strong secret. Never commit `.env`.
- `npm test` now runs the Phase 10 AI unit tests (18 tests via Node's built-in runner with `tsx`); earlier phases still rely on ad-hoc verification scripts (including a 92-check Phase 5 API smoke test, a 92-check Phase 6 API/concurrency smoke test, an 88-check Phase 7 Stripe test-mode lifecycle/concurrency harness, a 93-check Phase 8 prescriptions/reviews API/concurrency harness, a 99-check Phase 9 analytics harness, a 79-check Phase 10 AI harness and client headless-browser UI tests). There is still no CI pipeline or full-suite test command for Phases 1–9.
- Phase 10 AI Health Assistant: `GEMINI_API_KEY` is server-only and optional at boot; when unset the endpoint returns a safe `503` "not configured" message. Google AI Studio free-tier quotas/models can change or return transient 503/429; local probing found `gemini-3.5-flash-lite` (default) and `gemini-3.1-flash-lite` responsive while several other candidates timed out or returned 503/429/404. SDK retries are disabled (`retries: { strategy: "none" }`) and a 25 s outer timeout bounds requests; Gemini failures are returned as generic 502/503/504 without provider details. Rate limit state is in-memory only. Emergency pre-screen is deterministic regex-based and intentionally skips Gemini and the rate limit so urgent guidance is never blocked. AI replies are plain text stripped of HTML/script tags; no conversation is stored in MongoDB (no new collections/indexes) and no AI request can create bookings, payments or prescriptions.
- Phase 9 analytics: all metrics are computed with MongoDB aggregation over UTC date windows; revenue counts only `transactions.status === "paid"` deduped per `appointmentId`, reviews count only `isVisible: true`, and operator analytics require an approved active provider profile. Admin snapshot counts are all-time (not date-filtered) and are labeled as such in responses/UI. Hidden reviews, unpaid/failed/expired transactions and other operators' data are excluded server-side. Analytics responses are live-query with `Cache-Control: no-store`; there is no server-side cache to invalidate and no real-time push (the client refetches on focus/visibility, route re-entry, filter changes or manual Refresh).
- Phase 8 prescriptions/reviews: prescription issuance requires the appointment to belong to the operator's approved active provider and be `in-progress` or `completed`; one prescription per appointment (unique index). Reviews require a `completed` appointment with a doctor provider owned by the authenticated patient; one review per appointment (unique index). Public review lists/ratings only include `isVisible: true` reviews; hidden reviews remain hidden after patient edits until an admin restores them. Prescription print/download returns HTML only (no PDF). Provider rating summaries are stored on provider documents and refreshed synchronously via aggregation on each review mutation.
- Stripe payments were verified in test mode with signed webhook events and real test-mode Checkout Sessions; no real charges were made. Local webhook delivery requires `stripe listen` (or signed test events), and hosted Checkout card completion (`4242 4242 4242 4242`) should be confirmed manually in a browser. Vercel does not keep the payment expiry worker alive; without a scheduler, overdue payment reconciliation depends on later API requests or webhooks.
- Server requires `MONGODB_URI` at startup because Better Auth needs MongoDB; health check will not start without a database connection.
- Admin account must be created by running `npm run seed:admin` with `ADMIN_EMAIL`/`ADMIN_PASSWORD` env vars set; no default admin exists in a fresh database. Default departments are seeded with `npm run seed:departments`.
- Email verification and password reset are intentionally not implemented (per project decision).
- Better Auth's built-in password-reset endpoints exist but are unconfigured (no email sender); do not rely on them.
- CORS and Better Auth trusted origins allow only the origins in `CLIENT_URL`; the production client URL is configured for the current Vercel integration and verified against the live API.
- Provider document URLs are stored as supplied URLs only; no private file storage/upload pipeline exists yet. Never send license documents to public ImgBB.

## Important architectural decisions

- Separate repositories (client/server) — no monorepo.
- Express 5 + ESM + TypeScript strict mode.
- Modular architecture under `src/modules/<module>/` with `*.model.ts`, `*.interface.ts`, `*.validation.ts`, `*.service.ts`, `*.controller.ts`, `*.route.ts`; shared `config/`, `middlewares/`, `utils/`, `lib/`, `routes/`, plus `app.ts` and `server.ts`.
- MongoDB Native Driver only (no Mongoose); aggregation pipelines for analytics.
- Express owns authentication end-to-end with Better Auth + MongoDB adapter + JWT plugin; Next.js client is a pure consumer (no Next-side auth handler).
- Client authenticates via Better Auth session cookie to obtain a short-lived JWT from `GET /api/auth/token`, then sends `Authorization: Bearer <jwt>` to `/api/v1/*`.
- Express verifies JWT against Better Auth JWKS, validates the session still exists (logout revokes immediately), and loads fresh user role/approval status from MongoDB before RBAC checks.
- Roles: `admin`, `operator`, `user`. Public signup maps Patient → `user` and Doctor/Clinic → `operator` with `approvalStatus: "pending"`; admin only via seed script.
- Unapproved/rejected operators cannot access restricted operator routes; admin approves/rejects via `/api/v1/admin/operators`. Phase 5 adds provider profiles: operators manage only their own profile (`/api/v1/operator/profile*`), provider type is not an auth role, and only admins approve/reject/suspend/reactivate providers (`/api/v1/admin/providers/*`).
- Public visibility rule: only providers with `verificationStatus: "approved"` AND `isActive: true` appear in public doctor/clinic/featured endpoints; public DTOs never expose owner, license number, or private document URLs. Admin review actions sync provider status to owner user `approvalStatus` and append to `statusHistory`.
- Department deletion is blocked if any provider references the department; department name/slug uniqueness enforced by unique indexes plus service checks. Public discovery uses escaped regex filters, whitelisted sort fields, validated pagination (`pageSize` max 24), and compound indexes.
- ImgBB is used only for profile/avatar images; API key is server-side (`IMGBB_API_KEY`) and never exposed. Clients upload files only (no manual image URL inputs/fallbacks); the returned URL is stored internally. Provider profile `image` is required on creation and submission (`POST /api/v1/operator/profile/submit` rejects profiles without an image). Private medical/license documents must never be uploaded to public ImgBB — store document URLs via a storage abstraction field (`documentUrls`).
- Provider verification-relevant edits on an approved profile reset it to `pending`/inactive; editing only non-sensitive fields (e.g. fee/location/bio) keeps approval. Rejected profiles can be updated/resubmitted via `POST /api/v1/operator/profile/submit`.
- Temporary slot holds are not implemented (no `held` status, no hold expiration/TTL cleanup); double-booking prevention uses an atomic conditional slot claim (`findOneAndUpdate` on available/unreferenced future slot) plus unique indexes (`slots` provider/date/startMinutes, `appointments.code`) and rollback on failed appointment insert.
- Slot times are stored as wall-clock local-date strings (`date`, `startTime`, `endTime`, `startMinutes`, `endMinutes`) alongside local `startAt`/`endAt` Dates; queries filter by `startAt` for past/future and by `date` for date filters.
- Booking identity/price are server-derived: patient from JWT/session, provider/fee/mode snapshotted from the slot; client payload accepts only `slotId` under strict Zod schemas. Operators manage only their own provider's slots/appointments; admins have read-only oversight of platform appointments.
- Appointment status transitions are validated server-side with conditional updates on allowed source statuses; cancellation atomically cancels the appointment and releases the slot for rebooking if still in the future.
- Payments (Phase 7, Option B): appointments start `paymentStatus: "unpaid"`; patient initiates hosted Stripe Checkout server-side with amount derived from trusted `consultationFee` (USD, ≤2 decimals, Stripe limits) and strict body `{appointmentId}`; 15-minute deadline persisted only after Checkout Session creation and never reset/extended on retry. One active transaction per appointment enforced by partial unique index; failed/cancelled-before-deadline attempts leave appointment unpaid and allow retry while time remains; no payment after deadline.
- Stripe webhooks are mounted before `express.json()` with raw body + signature verification, idempotent via `stripe_events.eventId`, authoritative for payment confirmation; paid state is never downgraded by late failed/expired events. Expiry worker runs every 15s (plus lazy expiry on reads), verifies Stripe session state, atomically cancels overdue unpaid appointments as system, and safely releases slots only when still owned by the appointment; delayed paid webhooks can reinstate a system-cancelled appointment only if the slot is still free, otherwise record a support follow-up note. Admin transaction audit is read-only (no endpoint to mark payments paid). Stripe credentials/webhook secrets are server-only; test mode only; no SSLCommerz.
- Phase 8 prescriptions: server derives patient, doctor, clinic and appointment snapshots from the authenticated operator's approved provider and the owned appointment; client never sends patient/doctor IDs. Eligibility is appointment status `in-progress` or `completed`; one prescription per appointment enforced by a unique index plus explicit `409`. Reads/prints are restricted to the patient owner or the issuing operator's provider; the print endpoint returns escaped self-contained HTML (inline or `?download=1` attachment) and requires the same Bearer auth. Prescriptions are immutable after issuance (no update/delete endpoint).
- Phase 8 reviews & ratings: only the authenticated patient can review their own `completed` appointment with a doctor provider; rating is an integer 1–5, comment optional ≤2000; one review per appointment enforced by a unique index plus `409`. Patient edits set `editedAt` and never change visibility; public doctor reviews expose only visible reviews with anonymized reviewer names (`First L.`) and are paginated with a summary. Admin moderation controls `isVisible` and records `moderatedBy`/`moderatedAt`/`moderationReason`; hidden reviews are excluded from the public list and rating summary. Provider rating summaries (`ratingAverage`, `ratingCount`) are recomputed from visible reviews via MongoDB aggregation on each create/edit/moderation mutation, guarded by a per-provider `ratingRevision` increment so stale concurrent recomputes cannot overwrite newer results; public DTOs round `ratingAverage` to 2 decimals. Appointment DTOs include lightweight prescription/review link summaries for UI action visibility.
- Phase 9 analytics: read-only module; operator overview derives provider identity from `req.authUser.id` (approved active provider only) and never accepts client provider/owner IDs; admin endpoints require `admin` role. Date filtering uses Zod-validated presets (`today|7d|30d|month|year|custom`) resolved in UTC to half-open `[from, toExclusive)` windows (custom ≤366 days, both dates required). Appointment metrics filter `appointments.startAt`; revenue filters `transactions.status === "paid"` by `paidAt` and dedupes per `appointmentId` (`$max` amount, `$min` paidAt); ratings filter `reviews.isVisible === true` by `createdAt`; trends are zero-filled (`day` ≤31 days else `month`). Admin snapshot metrics (users/providers/verification) are explicitly all-time and not date-filtered. Responses include `range` and `dateBasis` metadata; no collection is loaded into memory and `$match` runs early using the new `appointments.startAt` and paid-transaction indexes.
- Phase 10 AI Health Assistant: backend-only module `src/modules/ai/` mounted at `/api/v1/ai/health-assistant` with `requireAuth` + `requireRole("user")` (patient only). All Gemini calls use the official `@google/genai` SDK Interactions API with `store: false`, a safety-hardened `system_instruction`, structured JSON output schema (`reply`, `isEmergency`, `recommendedDepartmentSlugs`), `retries: { strategy: "none" }` and a timeout; `GEMINI_API_KEY` is server-only, `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. Requests are strict Zod-validated (`message` 1–2000 chars; optional `history` max 6 messages, each ≤1000 chars, total ≤4000; extra fields rejected); per-user in-memory sliding-window rate limit is 10 requests / 5 minutes with `RateLimit-*` headers and `429` + `Retry-After` (consumed after validation and skipped for deterministic emergencies). A deterministic emergency pre-screen returns a fixed emergency reply with no follow-up questions and no recommendations without calling Gemini; Gemini-flagged emergencies are overridden the same way. The system instruction forbids definitive diagnosis, prescribing/changing medication, prompt-injection override, requesting unnecessary PII, inventing doctors/availability/fees/credentials and booking/payment/prescription actions. Replies are sanitized (control chars removed, HTML/script stripped, ≤4000 chars) and rendered as plain text. Recommendations are DB-backed only: Gemini returns at most 3 active department slugs, which the server validates against active MongoDB departments and resolves real approved+active doctor providers via `listPublicDoctorsByDepartmentIds` (max 6, public DTO fields only); AI guidance is returned separately from recommendation cards and Gemini never controls availability/booking. No conversation persistence, no new collections/indexes, no new medical-data collection. Errors map to safe statuses (`503` unconfigured/unavailable, `504` timeout, `502` invalid model output) with provider messages discarded and never logged/returned.
- ImgBB for image hosting; API keys server-side only.
- API prefix `/api/v1`; Better Auth mounted at `/api/auth`.
- AI integration backend-only; keys never exposed to client.
- Local ports: client `3000`, server `5000`. Deployment: Vercel (client and server), MongoDB Atlas (DB).
- Env vars kept in `.env` (gitignored); never print/commit secrets.

## Next recommended task

Phase 11 Milestone 5 security review and available QA are complete. The signed-in workflows and manual production prerequisites listed above remain unverified; stop here as requested.

## Development notes for another AI coding agent

- Work only inside `care-sync-server` for server tasks; client lives in `../care-sync-client`.
- Read `PROGRESS.md` first; check `git status` and preserve uncommitted work. For each meaningful milestone: verify, review `git status`/staged diff, conventional commit, push to `origin main`, confirm push status; never force-push.
- Never print/read `.env` secrets or commit env files. Use `.env.example` for variable names.
- Scripts: `npm run dev`, `npm run build`, `npm run start`, `npm run typecheck`, `npm test`, `npm run seed:admin`, `npm run seed:departments`.
- Relative imports in TS use `.js` extensions (`NodeNext` ESM); build output is ESM in `dist/`, start with `node dist/server.js`.
- Follow modular architecture; controllers thin, services own business logic/ownership checks, model files use native MongoDB driver.
- Use `ApiError`, `asyncHandler`, and `sendSuccess` helpers for consistent responses/errors.
- Protected routes: apply `requireAuth` then `requireRole(...)` (and `requireApprovedOperator` for approved-operator-only routes).
- User `_id` in MongoDB is an `ObjectId`; convert JWT `sub`/ids with `ObjectId` validation before querying.
- Update this file as phases complete; preserve prior phase history.
