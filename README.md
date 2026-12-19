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
