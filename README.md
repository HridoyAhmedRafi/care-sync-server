# CareSync Server

CareSync Server is the Express API for the separately maintained
[CareSync Client](../care-sync-client). It powers authentication, provider
discovery, appointment booking, payments, and the patient AI Health Assistant.

## Features

- Better Auth email/password authentication and optional Google OAuth, with
  short-lived JWTs and role-based access for patients, operators, and admins.
- MongoDB-backed provider/clinic and department discovery, availability,
  appointments, prescriptions, reviews, and analytics.
- Operator onboarding and admin approval/moderation workflows.
- Optional ImgBB profile-image upload integration.
- Optional Stripe-hosted Checkout, signed webhooks, receipts, and payment expiry
  processing.
- Optional server-side Google AI Studio Gemini health assistant and
  database-backed provider recommendations.
- Request validation, CORS allowlisting, security headers, centralized API
  errors, and health endpoint.

The server uses the **MongoDB Native Driver** through the `mongodb` package.
Mongoose is not used. Client and server remain separate repositories.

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
  server.ts     Database bootstrap, HTTP listener, worker, and shutdown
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
   comma-separated client origins. `BETTER_AUTH_URL` should be the API's
   reachable base URL. A strong `BETTER_AUTH_SECRET` is required in production.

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
| `npm test` | Run the configured Node test suite for AI and error middleware |
| `npm run seed:admin` | Create or promote the configured admin account |
| `npm run seed:departments` | Seed default departments |

The configured automated tests do not constitute a complete regression suite
for every earlier project phase.

## Render deployment preparation

This server is prepared for a Render **Web Service** running as a long-lived
Node.js process. It is not a serverless function: startup connects to MongoDB,
creates indexes, initializes Better Auth, starts the HTTP listener, and runs an
in-process payment-expiry worker. `render.yaml` describes the service settings
below; it does not deploy the service by itself. Automatic deploy triggers are
disabled in the Blueprint.

| Render setting | Value |
| --- | --- |
| Service type | Web Service |
| Runtime | Node |
| Node.js version | `24.24.0` (pinned by `.node-version`; matches the runtime used for verification) |
| Instances | One instance; the payment worker and AI rate limiter are process-local |
| Build command | `npm ci && npm run build` |
| Start command | `npm start` |
| Health-check path | `/api/v1/health` |

Use the repository root as the service root. Choose the Render region and an
always-on plan suitable for production; those cost and account decisions are
intentionally not encoded in `render.yaml`. The service listens on Render's
injected `PORT`. Do not run `npm run dev` in production.

### Production environment

Configure these values in the Render service environment before deployment:

- `NODE_ENV=production`.
- `MONGODB_URI` — the MongoDB Atlas connection URI. Permit the Render service
  to reach the Atlas cluster; keep credentials in Render's environment settings.
- `DB_NAME` — the application database name (the Blueprint defaults it to
  `care-sync-db`).
- `BETTER_AUTH_URL` — the service's public HTTPS base URL, without a trailing
  slash (for example, the service's own `https://<service-name>.onrender.com`
  URL). This value must match the API URL used by the client and is the Better
  Auth/JWT issuer and audience.
- `BETTER_AUTH_SECRET` — a stable, strong secret. The Blueprint asks Render to
  generate it; do not replace it on routine redeploys.
- `CLIENT_URL` — the exact deployed client origin, such as
  `https://<client-domain>`. Multiple allowed origins can be comma-separated.
- `PORT` is supplied by Render; do not hardcode it in service settings.

The production schema explicitly requires `MONGODB_URI` and
`BETTER_AUTH_SECRET`. `BETTER_AUTH_URL` and `CLIENT_URL` have local-development
defaults in code, but must be set to their public production URLs for auth,
cookies, and CORS to work. Optional integrations remain controlled by the
environment variables listed above: `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` together, `IMGBB_API_KEY`, `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL`,
`GEMINI_API_KEY`, and `GEMINI_MODEL`. `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and
`ADMIN_NAME` are only needed when running the admin seed command. Never place
these secrets in `render.yaml`.

Configure the Google OAuth authorized redirect URI with the deployed API
callback URL. Register the Stripe webhook at
`https://<api-domain>/api/v1/payments/webhook` and set the success/cancel URLs
to the deployed client routes when enabling payments. These are manual
third-party setup steps; this repository change performs no deployment or
service configuration.

### Startup and health checks

The process validates environment variables before bootstrap. In production it
must connect to MongoDB and finish `ensureIndexes()` before listening, so bad
credentials, network access, or conflicting existing index data prevent the
service from becoming healthy. Render's HTTP check accepts the health route's
`200` response. The endpoint reports the database connection state captured by
the process, but it does not issue a fresh MongoDB ping on each check; it is not
a full database-readiness probe.

Render sends SIGTERM during service shutdown. The server stops the expiry
worker, closes the HTTP listener, and disconnects MongoDB after the listener
closes. Keep the service at one instance: the payment-expiry worker, Better Auth
rate limits, and AI rate-limit state are process-local and are not coordinated
across multiple instances. Better Auth's production defaults enable in-memory
rate limiting; the AI assistant allows 10 requests per authenticated user per
5 minutes. The API has no general application-wide rate limiter. Avoid scaling
to multiple instances until process-local features are coordinated, and
configure health monitoring, restart behavior, and suitable edge-level abuse
protection before public launch.

The general JSON request limit is 1 MiB. Authenticated image uploads use a
route-specific 8 MiB JSON limit to support the client's maximum 5 MiB image
after base64 encoding; request authentication runs before that larger parser.

The prior `vercel.json` was removed because it pointed Vercel at
`dist/server.js`, which runs bootstrap and `app.listen()` rather than exporting
a serverless handler. This project remains a long-running Express service.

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
| `BETTER_AUTH_URL` | Public base URL of this API; used for Better Auth and JWT issuer/audience. | `http://localhost:5000` |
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
| `ADMIN_PASSWORD` | Admin seed account password; required by `npm run seed:admin` and must be at least 8 characters. | `replace_with_a_unique_seed_password` |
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
