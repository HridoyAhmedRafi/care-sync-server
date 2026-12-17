# CareSync Server — Progress

## Project overview

Express API server for CareSync, a healthcare appointment booking and telehealth platform. Separate repository from the Next.js client (`../care-sync-client`); never create a monorepo or nest one repo inside the other. Stack: Node.js, Express 5, TypeScript (ESM), MongoDB Atlas via MongoDB Native Driver (no Mongoose), Zod validation, modular architecture, Better Auth with JWT/RBAC (roles: `admin`, `operator`, `user`), Stripe Checkout + webhooks, ImgBB image hosting, backend-only AI integration. Deployed on Render with MongoDB Atlas.

## Current development phase

Phase 2 — Server Foundation (complete; awaiting approval before Phase 3).

Repository state: Server foundation is in place and builds/runs. No auth modules or business feature modules implemented yet.

## Completed tasks

### Phase 1
- Repository inspection and architecture planning.
- Created this `PROGRESS.md`.

### Phase 2
- Added TypeScript (`typescript` v7, `tsx`, `@types/node`, `@types/express`, `@types/cors`) with strict ESM `tsconfig.json` (`NodeNext`, `rootDir: src`, `outDir: dist`).
- Added scripts: `dev` (`tsx watch src/server.ts`), `build` (`tsc -p tsconfig.json`), `start` (`node dist/server.js`), `typecheck` (`tsc --noEmit`).
- Installed runtime deps: `mongodb`, `zod`, `helmet`, `cors` (with existing `express`, `dotenv`).
- Implemented Zod environment validation in `src/config/env.ts` (`NODE_ENV`, `PORT` default `5000`, `CLIENT_URL` default `http://localhost:3000`, optional `MONGODB_URI` in development but required in production, `DB_NAME` default `care-sync-db`); added `.env.example`.
- Implemented MongoDB native driver connection helper in `src/config/database.ts` (`connectDatabase`, `disconnectDatabase`, `getDatabase`, status helpers, 10s server-selection timeout). Server starts without DB when `MONGODB_URI` is unset in development (logs warning; health reports `not_configured`).
- Split `app.ts` (middleware + routes + error handling) from `server.ts` (DB connect, listener, graceful shutdown on SIGINT/SIGTERM).
- Added Helmet, CORS allowlist using `CLIENT_URL` (comma-separated supported; credentials enabled; rejected origins return 403), JSON/urlencoded body parsing (1 MB limit), `ApiError`, centralized error + 404 middleware (hides internal errors/stack in production).
- Added `GET /` API info and `GET /api/v1/health` health check (`status`, `uptime`, `timestamp`, `database`).
- Added shared utilities: `ApiError`, `asyncHandler`, `sendSuccess`/`sendNoContent`.
- Updated `.gitignore` (`dist`, `*.log`, `.DS_Store`).
- Verified local dev servers: client on `http://localhost:3000` (200), server on `http://localhost:5000` (`/api/v1/health` 200; unknown route 404).

### Changed / created files (Phase 2)
- `package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `tsconfig.json`
- `src/app.ts`, `src/server.ts`
- `src/config/env.ts`, `src/config/database.ts`
- `src/middlewares/error.middleware.ts`
- `src/routes/index.ts`, `src/routes/health.route.ts`
- `src/utils/ApiError.ts`, `src/utils/asyncHandler.ts`, `src/utils/sendResponse.ts`
- `PROGRESS.md`

## Verification results

- `npm run typecheck` — passed (no errors).
- `npm run build` — passed; compiled output in `dist/`.
- `npm run dev` — server started on port 5000; warning logged because `MONGODB_URI` is not configured.
- `GET http://localhost:5000/api/v1/health` — `200` with `{"success":true,...,"database":"not_configured"}`.
- `GET http://localhost:5000/` — `200` API info.
- `GET http://localhost:5000/api/v1/missing` — `404` JSON error.
- Client `npm run dev` — Next.js ready on `http://localhost:3000`, `GET /` returned `200`.

## Pending tasks

- Phase 3 (awaiting approval): Better Auth with JWT/JWKS on Express, auth module, JWT verification + RBAC middleware, user model/roles; reconcile client-side Better Auth route (`src/app/api/auth/[...all]/route.ts`) and broken double `createAuthClient` in client `src/lib/auth-client.ts`.
- Add feature modules per approved roadmap: users, doctors, departments, clinics, slots, appointments, prescriptions, payments, reviews, analytics, ai-assistant.
- Implement Stripe Checkout + webhook verification, ImgBB upload integration, Gemini backend proxy, MongoDB indexes, tests, Render/Vercel deployment configs.

## Known issues

- `.env` is currently empty; `MONGODB_URI` is not set, so local DB connection is skipped and health reports `database: "not_configured"`. Add `MONGODB_URI` to `.env` (never commit it) to enable Atlas connection.
- `npm test` is still the default failing script; no test framework configured yet.
- Auth decision approved conceptually (Better Auth + JWT/RBAC on Express), not yet implemented. Client still contains temporary Next-side Better Auth setup.
- Phase 1/2 working tree remains uncommitted by design (no commits without approval).
- CORS allows only origins in `CLIENT_URL`; add production Vercel domain (comma-separated) when deploying.

## Important architectural decisions

- Separate repositories (client/server) — no monorepo.
- Express 5 + ESM + TypeScript strict mode.
- Modular architecture under `src/modules/<module>/` with `*.model.ts`, `*.interface.ts`, `*.validation.ts`, `*.service.ts`, `*.controller.ts`, `*.route.ts`; shared `config/`, `middlewares/`, `utils/`, `lib/`, `routes/`, plus `app.ts` and `server.ts`.
- MongoDB Native Driver only (no Mongoose); aggregation pipelines for analytics.
- Better Auth with JWT/RBAC; roles `admin`, `operator`, `user`; email verification and password reset not required.
- Temporary slot hold not required; double-booking prevention mandatory (atomic slot claim + unique constraints).
- Stripe Checkout + backend webhook verification (test mode); no SSLCommerz.
- ImgBB for image hosting; API keys server-side only.
- API prefix `/api/v1` (Better Auth endpoints planned under `/api/auth`).
- AI integration backend-only; keys never exposed to client.
- Local ports: client `3000`, server `5000`. Deployment: Vercel (client), Render (server), MongoDB Atlas (DB).
- Env vars kept in `.env` (gitignored); never print/commit secrets.

## Next recommended task

Get approval to start Phase 3 (Auth Foundation): align client/server Better Auth + JWT/RBAC architecture, implement user/role model, auth middleware and RBAC, fix client auth client, and verify signup/login/protected routes. Do not start until approved.

## Development notes for another AI coding agent

- Work only inside `care-sync-server` for server tasks; client lives in `../care-sync-client`.
- Read `PROGRESS.md` first; check `git status` and preserve uncommitted work. No commits unless explicitly asked.
- Never print/read `.env` secrets or commit env files. Use `.env.example` for variable names.
- Scripts: `npm run dev`, `npm run build`, `npm run start`, `npm run typecheck`.
- Relative imports in TS use `.js` extensions (`NodeNext` ESM); build output is ESM in `dist/`, start with `node dist/server.js`.
- Follow modular architecture; controllers thin, services own business logic/ownership checks, model files use native MongoDB driver.
- Use `ApiError`, `asyncHandler`, and `sendSuccess` helpers for consistent responses/errors.
- Update this file as phases complete; preserve prior phase history.
