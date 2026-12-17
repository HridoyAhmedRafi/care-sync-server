# CareSync Server — Progress

## Project overview

Express API server for CareSync, a healthcare appointment booking and telehealth platform. Separate repository from the Next.js client (`../care-sync-client`); never create a monorepo or nest one repo inside the other. Stack: Node.js, Express 5, TypeScript (ESM), MongoDB Atlas via MongoDB Native Driver (no Mongoose), Zod validation, modular architecture, Better Auth (email/password + Google OAuth) with JWT plugin and RBAC (roles: `admin`, `operator`, `user`), Stripe Checkout + webhooks, ImgBB image hosting, backend-only AI integration. Deployed on Render with MongoDB Atlas.

## Current development phase

Phase 3 — Authentication Foundation (complete; awaiting approval before Phase 4).

Repository state: Server foundation and authentication are implemented and verified. No booking, payment, or other business feature modules implemented yet.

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
  - Production cookie attributes set to `HttpOnly`, `Secure`, `SameSite=None` for cross-site Vercel/Render deployment; trusted origins from `CLIENT_URL`.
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

## Verification results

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
- Google OAuth configuration — verified with temporary dummy credentials on port 5001: `/api/v1/auth/providers` returns `google: true`; `POST /api/auth/sign-in/social` returns `200` with a redirect URL to `accounts.google.com` containing the configured client id. With Google unset, providers returns `google: false` and social sign-in returns `404 PROVIDER_NOT_FOUND`; client disables the Google button.
- CORS — preflight for auth and API endpoints returns `204` with allowed origin/credentials/authorization headers; disallowed origin returns `403`.
- Session cookie — `HttpOnly` set with `Access-Control-Allow-Credentials: true`.
- Local dev server — running on `http://localhost:5000`; `GET /api/v1/health` returns `200` with `database: "connected"`.
- Test data cleanup — all test users/sessions/accounts/verification/JWKS documents removed from `care-sync-db`; database returned to empty state.

## Pending tasks

- Phase 4 (awaiting approval): business feature modules per approved roadmap — doctors, departments, clinics, slots, appointments, prescriptions, payments, reviews, analytics, ai-assistant. Do not start automatically.
- Configure real Google OAuth credentials and test the full Google consent/callback round-trip in a browser (callback URL to register in Google Cloud Console: `http://localhost:5000/api/auth/callback/google` for local dev).
- Implement Stripe Checkout + webhook verification, ImgBB upload integration, Gemini backend proxy, business collection indexes, tests, Render/Vercel deployment configs.

## Known issues

- Google OAuth credentials are not set in local `.env`; the server reports `google: false` and the client disables the Google login button until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are provided.
- Local `.env` contains a generated `BETTER_AUTH_SECRET`; production must set its own strong secret. Never commit `.env`.
- `npm test` is still the default failing script; no automated test framework configured yet (verification was performed with ad-hoc scripts).
- Server now requires `MONGODB_URI` at startup because Better Auth needs MongoDB; health check will not start without a database connection.
- Admin account must be created by running `npm run seed:admin` with `ADMIN_EMAIL`/`ADMIN_PASSWORD` env vars set; no default admin exists in a fresh database.
- Email verification and password reset are intentionally not implemented (per project decision).
- Better Auth's built-in password-reset endpoints exist but are unconfigured (no email sender); do not rely on them.
- CORS/trusted origins allow only origins in `CLIENT_URL`; add the production Vercel domain (comma-separated) when deploying.

## Important architectural decisions

- Separate repositories (client/server) — no monorepo.
- Express 5 + ESM + TypeScript strict mode.
- Modular architecture under `src/modules/<module>/` with `*.model.ts`, `*.interface.ts`, `*.validation.ts`, `*.service.ts`, `*.controller.ts`, `*.route.ts`; shared `config/`, `middlewares/`, `utils/`, `lib/`, `routes/`, plus `app.ts` and `server.ts`.
- MongoDB Native Driver only (no Mongoose); aggregation pipelines for analytics.
- Express owns authentication end-to-end with Better Auth + MongoDB adapter + JWT plugin; Next.js client is a pure consumer (no Next-side auth handler).
- Client authenticates via Better Auth session cookie to obtain a short-lived JWT from `GET /api/auth/token`, then sends `Authorization: Bearer <jwt>` to `/api/v1/*`.
- Express verifies JWT against Better Auth JWKS, validates the session still exists (logout revokes immediately), and loads fresh user role/approval status from MongoDB before RBAC checks.
- Roles: `admin`, `operator`, `user`. Public signup maps Patient → `user` and Doctor/Clinic → `operator` with `approvalStatus: "pending"`; admin only via seed script.
- Unapproved/rejected operators cannot access restricted operator routes; admin approves/rejects via `/api/v1/admin/operators`.
- Temporary slot hold not required; double-booking prevention mandatory (atomic slot claim + unique constraints) in later phases.
- Stripe Checkout + backend webhook verification (test mode); no SSLCommerz.
- ImgBB for image hosting; API keys server-side only.
- API prefix `/api/v1`; Better Auth mounted at `/api/auth`.
- AI integration backend-only; keys never exposed to client.
- Local ports: client `3000`, server `5000`. Deployment: Vercel (client), Render (server), MongoDB Atlas (DB).
- Env vars kept in `.env` (gitignored); never print/commit secrets.

## Next recommended task

Await approval to start Phase 4 (business feature modules). On approval, begin with doctors/departments/clinics and slot/appointment models with atomic double-booking prevention, using the established modular pattern and RBAC middleware. Do not start until approved.

## Development notes for another AI coding agent

- Work only inside `care-sync-server` for server tasks; client lives in `../care-sync-client`.
- Read `PROGRESS.md` first; check `git status` and preserve uncommitted work. No commits unless explicitly asked.
- Never print/read `.env` secrets or commit env files. Use `.env.example` for variable names.
- Scripts: `npm run dev`, `npm run build`, `npm run start`, `npm run typecheck`, `npm run seed:admin`.
- Relative imports in TS use `.js` extensions (`NodeNext` ESM); build output is ESM in `dist/`, start with `node dist/server.js`.
- Follow modular architecture; controllers thin, services own business logic/ownership checks, model files use native MongoDB driver.
- Use `ApiError`, `asyncHandler`, and `sendSuccess` helpers for consistent responses/errors.
- Protected routes: apply `requireAuth` then `requireRole(...)` (and `requireApprovedOperator` for approved-operator-only routes).
- User `_id` in MongoDB is an `ObjectId`; convert JWT `sub`/ids with `ObjectId` validation before querying.
- Update this file as phases complete; preserve prior phase history.
