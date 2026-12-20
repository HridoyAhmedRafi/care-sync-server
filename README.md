# CareSync Server

CareSync Server is the Express API for the separately maintained
[CareSync Client](../care-sync-client). It powers authentication, provider
discovery, appointment booking, payments, and the patient AI Health Assistant.

## Features

- Better Auth email/password authentication with signup password validation
  (at least 6 characters, one uppercase letter, one lowercase letter) and
  optional Google OAuth, with short-lived JWTs and role-based access for
  patients, operators, and admins.
- MongoDB-backed provider/clinic and department discovery, availability,
  appointments, prescriptions, reviews, and analytics.
- Self-service profile updates for name, image, and optional bio and phone
  number; protected fields such as email, role, and approval status cannot be
  changed through the profile endpoint.
- Operator onboarding and admin approval/moderation workflows, plus admin user
  role management with self-role-change and last-admin protections.
- Operator access to patient contact details (phone and optional bio) scoped to
  the operator's own appointments and prescriptions.
- Optional ImgBB profile-image upload integration.
- Optional Stripe-hosted Checkout, signed webhooks, receipts, and payment expiry
  processing.
- Optional server-side Google AI Studio Gemini health assistant and
  database-backed provider recommendations.
- Request validation, CORS allowlisting, security headers, centralized API
  errors, and health endpoint.

The server uses the **MongoDB Native Driver** through the `mongodb` package.
Mongoose is not used. Client and server remain separate repositories.

### Live deployment

- API: <https://care-sync-server-iota.vercel.app>
- Client: <https://care-sync-client-tawny.vercel.app>

### Demo and placeholder content

No default test accounts or credentials are bundled in this repository. Admin
accounts are created or promoted with `npm run seed:admin` and your own
`ADMIN_EMAIL`/`ADMIN_PASSWORD` values; patient and operator accounts are created
through the client signup flow. Do not commit real credentials or use placeholder
seed values outside local documentation.

## Technology

- Node.js, Express 5, TypeScript (ES modules)
- MongoDB Native Driver and MongoDB Atlas (or local MongoDB)
- Zod, Better Auth, `jose`, Stripe SDK, and Google GenAI SDK
- npm with `package-lock.json`

## Repository layout

```text
src/
  config/       Environment validation, MongoDB connection, and indexes
  lib/          Auth, JWT, Stripe, and ImgBB integrations
  middlewares/  Authentication, authorization, validation, and error handling
  modules/      Feature modules (auth, providers, appointments, payments, etc.)
  routes/       API route composition and health endpoint
  scripts/      Admin and department seed commands
  app.ts        Express app and middleware setup
  server.ts     Local database bootstrap, HTTP listener, worker, and shutdown
  index.ts      Vercel Function entry point with cached database bootstrap
```

Feature routes are mounted under `/api/v1`; Better Auth endpoints use
`/api/auth`. The unauthenticated health route is
`GET /api/v1/health`.

## Requirements

- Node.js compatible with the installed dependencies
- npm
- MongoDB (the API requires a reachable MongoDB instance to start)

Google OAuth, ImgBB, Stripe, and Gemini are optional integrations. Their related
features require credentials from Google Cloud, ImgBB, Stripe, or Google AI
Studio respectively. Without those credentials, the corresponding integration
is unavailable; Gemini API calls are made only by this server.

## Local setup

1. Install dependencies:

   ```sh
   npm ci
   ```

2. Create the local environment file:

   ```sh
   cp .env.example .env
   ```

   On Windows PowerShell, use `Copy-Item .env.example .env`.

3. Ensure MongoDB is running and set `MONGODB_URI` to its connection URI.
   The example points to a local MongoDB instance. For MongoDB Atlas, use the
   connection URI supplied for your own database and keep credentials private.
   `DB_NAME` selects the database.

4. `CLIENT_URL` defaults to `http://localhost:3000` and may contain
   comma-separated client origins. In local development `BETTER_AUTH_URL`
   should be the API's reachable base URL (default `http://localhost:5000`).
   In production it must be the public frontend auth origin, because Better
   Auth, JWT issuer/audience, and the JWKS URL all use the same-origin client
   auth proxy; production validation requires it to use HTTPS and match one of
   the allowed `CLIENT_URL` origins. A strong `BETTER_AUTH_SECRET` is required
   in production.

5. Start the API in watch mode:

   ```sh
   npm run dev
   ```

   The default API address is <http://localhost:5000>. Start the client
   separately and ensure its `NEXT_PUBLIC_API_URL` and this server's
   `CLIENT_URL` agree.

For local Google OAuth, configure both Google credential variables and register
`http://localhost:5000/api/auth/callback/google` as an authorized redirect URI
in the Google OAuth client.

### Optional initial data

- `npm run seed:departments` inserts the default department records.
- `npm run seed:admin` creates an admin if the account does not exist, or
  promotes the existing account without changing its password. Set
  `ADMIN_EMAIL` and `ADMIN_PASSWORD`; `ADMIN_NAME` is optional. Do not use
  placeholder seed credentials outside local documentation.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the API with `tsx` watch mode |
| `npm run build` | Bundle the TypeScript server into `dist/` with tsup |
| `npm run start` | Run the built `dist/server.js`; build first |
| `npm run typecheck` | Run TypeScript checking |
| `npm test` | Run the configured Node test suite (AI safety/validation/rate limits, appointments, signup password policy, admin role validation, profile validation, support tickets, and error middleware) |
| `npm run seed:admin` | Create or promote the configured admin account |
| `npm run seed:departments` | Seed default departments |

The configured automated tests cover the listed validation, authorization-helper,
rate-limit, and error-handling areas; they do not constitute a complete
regression or end-to-end suite for every earlier project phase. The GitHub
Actions workflow in `.github/workflows/ci.yml` runs TypeScript checking, the test
suite, and the production build on pushes and pull requests. It uses Node.js 22,
installs with `npm ci`, contains no secrets, and does not deploy anything.

## Vercel deployment

Vercel is the deployment target for both CareSync repositories. The Vercel
Function entry point is `src/index.ts`, which exports an Express application
without calling `app.listen()`. `vercel.json` routes all paths to that function.
The first request in a warm function instance connects to MongoDB, ensures
indexes, and creates Better Auth once; the MongoDB Native Driver client and
initialized application are reused for subsequent requests in that instance.

The local `src/server.ts` entry point remains available for `npm run dev` and
`npm start`. `npm run build` uses tsup to emit the local server and function
entry bundles in `dist/`; Vercel compiles the configured TypeScript function
source with its Node.js runtime. Use the repository root as the Vercel project
root and do not set a custom output directory.

### Production environment

Configure these values in the **server** Vercel project's Production
environment:

- `NODE_ENV=production`.
- `MONGODB_URI` and `DB_NAME` for the MongoDB database.
- `BETTER_AUTH_URL` — the public auth origin, without a trailing slash, used
  by Better Auth, JWT issuer/audience, and the JWKS URL. Production value:
  `https://care-sync-client-tawny.vercel.app` (the frontend auth-proxy origin;
  it must match one of the allowed `CLIENT_URL` origins). Local development
  continues to use `http://localhost:5000`.
- `BETTER_AUTH_SECRET` — a stable, strong secret stored only in the server
  project's environment.
- `CLIENT_URL` — the exact browser client origin, without a path. Production
  value: `https://care-sync-client-tawny.vercel.app`. Multiple allowed client
  origins may be comma-separated.

The **client** Vercel project uses
`NEXT_PUBLIC_API_URL=https://care-sync-server-iota.vercel.app`. It is public
configuration and must not contain credentials. In production, the client
proxies `/api/auth/*` to the API so the session cookie is first-party; direct
`/api/v1/*` calls continue to use Bearer tokens. CORS and Better Auth trusted
origins both use `CLIENT_URL`; its value is trimmed and trailing slashes are
removed before exact origin matching. Do not include an API path in either
origin variable.

Optional server integrations remain controlled by `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `IMGBB_API_KEY`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`,
`GEMINI_API_KEY`, and `GEMINI_MODEL`. Never put these credentials in the
client project or a `NEXT_PUBLIC_*` variable.

Register the Google OAuth callback
`https://care-sync-client-tawny.vercel.app/api/auth/callback/google` in Google
Cloud; the client rewrite forwards it to the API. Register the Stripe webhook at
`https://care-sync-server-iota.vercel.app/api/v1/payments/webhook`. The webhook
route continues to receive the raw request body before JSON parsing for Stripe
signature verification.

### Serverless limitations

The 15-second payment-expiry worker is intentionally started only by the local
long-running `src/server.ts`; it is not started by the Vercel Function. Payment
deadline checks and expiry reconciliation still run on relevant API requests
and Stripe webhooks, but cancellation and slot release can be delayed when no
request or webhook arrives after a deadline. No external scheduler is
configured. The AI rate limiter is process-local and therefore is not a
globally shared limit across Vercel function instances. Better Auth's
in-memory rate limits have the same instance-scoped limitation.

The function bootstraps the database and indexes on its first request, so a
database connectivity or index-creation failure returns a safe API error. The
health endpoint reports the database connection state captured by that
function instance; it does not issue a fresh database ping for every request.
The general JSON request limit is 1 MiB. Authenticated image uploads use the
route-specific 8 MiB limit to accommodate the client's maximum 5 MiB image
after base64 encoding.

## Environment variables

Copy `.env.example` to `.env`. Values shown below are safe local examples or
explicit replacement placeholders, not credentials.

| Variable | Purpose and requirement | Safe example |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode; defaults to `development`. | `development` |
| `PORT` | HTTP listening port; defaults to `5000`. | `5000` |
| `CLIENT_URL` | Comma-separated allowed/trusted client origins; defaults to the local client origin. | `http://localhost:3000` |
| `MONGODB_URI` | MongoDB connection URI. Required to start the API; production validation also requires it. | `mongodb://127.0.0.1:27017/care-sync-db` |
| `DB_NAME` | MongoDB database name; defaults to `care-sync-db`. | `care-sync-db` |
| `BETTER_AUTH_URL` | Public auth origin used by Better Auth, JWT issuer/audience, and JWKS. Local: API origin. Production: frontend auth-proxy origin matching a `CLIENT_URL` origin. | `http://localhost:5000` |
| `BETTER_AUTH_SECRET` | Better Auth secret; optional in development, required in production. Use a generated secret. | `replace_with_a_generated_random_secret` |
| `GOOGLE_CLIENT_ID` | First half of optional Google OAuth configuration; must be set with `GOOGLE_CLIENT_SECRET`. | `replace_with_google_oauth_client_id` |
| `GOOGLE_CLIENT_SECRET` | Secret half of optional Google OAuth configuration; keep server-side. | `replace_with_google_oauth_client_secret` |
| `IMGBB_API_KEY` | Optional ImgBB key used by server-side profile/avatar uploads. | `replace_with_imgbb_api_key` |
| `STRIPE_SECRET_KEY` | Optional Stripe server key for hosted Checkout. | `replace_with_stripe_test_secret_key` |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret; configure with Stripe for signed event processing. | `replace_with_stripe_webhook_signing_secret` |
| `STRIPE_PUBLISHABLE_KEY` | Accepted by environment validation but currently unused by server code; hosted Checkout does not need a client key. | `replace_with_stripe_publishable_key` |
| `STRIPE_SUCCESS_URL` | Optional hosted Checkout success-return URL; defaults to the first `CLIENT_URL` plus `/payments/success`. The session ID parameter is appended. | `http://localhost:3000/payments/success` |
| `STRIPE_CANCEL_URL` | Optional hosted Checkout cancel-return URL; defaults to the first `CLIENT_URL` plus `/payments/cancel`. The session ID parameter is appended. | `http://localhost:3000/payments/cancel` |
| `ADMIN_EMAIL` | Admin seed account email; required by `npm run seed:admin`. | `admin@example.test` |
| `ADMIN_PASSWORD` | Admin seed account password; required by `npm run seed:admin` and must satisfy the signup password policy (at least 6 characters, including one uppercase and one lowercase letter). | `replace_with_a_unique_seed_password` |
| `ADMIN_NAME` | Optional name used when creating the seeded admin; defaults to `CareSync Admin`. | `CareSync Admin` |
| `GEMINI_API_KEY` | Optional Google AI Studio API key for the server-only AI Health Assistant. | `replace_with_google_ai_studio_api_key` |
| `GEMINI_MODEL` | Gemini model identifier; defaults to `gemini-3.5-flash-lite`. | `gemini-3.5-flash-lite` |

Only `NODE_ENV`, `PORT`, `CLIENT_URL`, `DB_NAME`, and `BETTER_AUTH_URL` have
schema defaults. `MONGODB_URI` is still required at runtime because startup
connects to MongoDB. Google OAuth credentials must be configured together.
Never put server credentials in the client repository, browser bundle, or
`NEXT_PUBLIC_*` variables.

## Related documentation

- [Client setup](../care-sync-client/README.md)
- [Server progress](./PROGRESS.md)
