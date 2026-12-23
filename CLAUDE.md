# CLAUDE.md: Acquisitions API

Project index for AI assistants and new contributors. Read this before changing code. Keep it current when structure, conventions or known issues change.

## What this is

A REST API in Node 22, Express 5 and plain JavaScript ES modules, with no TypeScript or build step. It uses Neon Postgres through Drizzle ORM and the Neon serverless HTTP driver.

**Status:** it's a learning project in a DevOps track. Auth works; users CRUD is partly built; there's no acquisitions domain yet.

## Commands

| Task                                             | Command                                                     |
| ------------------------------------------------ | ----------------------------------------------------------- |
| Run locally, no Docker (uses `.env`, Neon Cloud) | `npm run dev`                                               |
| Dev in Docker with Neon Local                    | `npm run dev:docker` (runs `scripts/dev.sh`)                |
| Prod in Docker with Neon Cloud                   | `npm run prod:docker` (runs `scripts/prod.sh`)              |
| Lint / fix                                       | `npm run lint` / `npm run lint:fix`                         |
| Format                                           | `npm run format`                                            |
| New migration from model changes                 | `npm run db:generate`                                       |
| Apply migrations                                 | `npm run db:migrate` (targets the `DATABASE_URL` in `.env`) |
| Drizzle Studio                                   | `npm run db:studio`                                         |

There's no test runner and no `tests/` folder yet. ESLint already declares Jest globals for `tests/**`.

## Layout

```
src/
  index.js            loads dotenv, imports server.js
  server.js           app.listen(PORT)
  app.js              middleware stack and route mounting; exports app (no listen, so it's testable)
  config/             database.js (Drizzle + Neon), logger.js (Winston), arcjet.js (security rules)
  middlewares/        security.middleware.js (Arcjet: shield, bot, per-role rate limit),
                      auth.middleware.js (authenticateToken: JWT -> req.user; requireRole(...roles))
  routes/             *.routes.js: URL -> controller only
  controllers/        *.controller.js: validate, call service, shape HTTP response
  services/           *.service.js: business logic + DB; no req/res
  models/             Drizzle pgTable definitions (drizzle-kit reads src/models/*.js)
  validations/        Zod schemas
  utils/              jwt.js, cookies.js, format.js
drizzle/              generated SQL migrations + meta (don't hand-edit)
scripts/              dev.sh, prod.sh (Docker startup)
Dockerfile            targets: development, prod-deps, production (default)
docker-compose.dev.yml / docker-compose.prod.yml
```

## Request pipeline (app.js order)

`helmet` → `cors()` (open to all origins) → `cookieParser` → `express.json` / `urlencoded` → `morgan` (piped to Winston) → `securityMiddleware` (**every** route, `/health` included) → routes.

## Endpoints

| Method and path            | Handler          | State                                                                                                                           |
| -------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| GET `/`, `/health`, `/api` | inline in app.js | working                                                                                                                         |
| POST `/api/auth/sign-up`   | `signup`         | working: 201, sets `token` cookie; 400 validation; 409 duplicate                                                                |
| POST `/api/auth/sign-in`   | `signin`         | working: 200, sets cookie; 401 for unknown email or wrong password (same message)                                               |
| POST `/api/auth/sign-out`  | `signout`        | working: clears cookie                                                                                                          |
| GET `/api/users`           | `fetchAllUsers`  | working; admin only (`authenticateToken` + `requireRole('admin')`); 401/403 otherwise                                           |
| GET `/api/users/:id`       | `getUserById`    | working; requires auth. 400 bad id, 404 missing                                                                                 |
| PUT `/api/users/:id`       | `updateUser`     | working; requires auth. Self or admin only; only admins change `role`; 409 duplicate email; re-issues the cookie on self-update |
| DELETE `/api/users/:id`    | `deleteUser`     | working; requires auth. Self or admin only; clears the cookie on self-delete                                                    |

## Data model

One table, `users` (`src/models/user.model.js`, migration `drizzle/0000_noisy_puck.sql`): `id` serial PK, `username` varchar(255), `email` varchar(255) unique, `password` text (bcrypt hash), `role` varchar(50) default `'user'`, `created_at`, `updated_at` (default now; nothing updates `updated_at`).

The API field `name` maps to the DB column `username`. The controller maps it back to `name` in responses.

## Conventions (follow these)

- **Imports:** use the `#alias/*` paths from `package.json` `imports`, always with the `.js` extension: `import { db } from '#config/database.js'`. Relative paths only inside `src/` root files.
- **Layers:** routes stay thin. Controllers own HTTP: `safeParse` → `formatValidationErrors` → 400, status codes, cookies. Services own logic and Drizzle queries and never touch `req`/`res`.
- **Errors:** services throw `new Error('<exact message>')`. Controllers branch on `error.message` string equality to choose 4xx, log with `logger.error('Error during <action>:', error)`, and pass anything else to `next(error)`. There's no custom error class and no central error handler; Express's default handles `next(error)`. If you change a service message, update the controller check.
- **Never return the password hash:** use `.returning({...})` or select explicit columns.
- **Auth:** JWT payload `{ id, email, role }`, 1h expiry (`utils/jwt.js`), stored in an `httpOnly`, `sameSite=strict` cookie named `token` (15 min `maxAge`; `secure` in production). Use `cookies.set/clear/get` from `utils/cookies.js`.
- **Logging:** `import logger from '#config/logger.js'`; `logger.info` on success, `logger.error` on catch. Logs go to `logs/combined.log`, `logs/error.log` and the console (JSON in production).
- **Responses:** success is `{ message, ...data }`; errors are `{ error: string }`. Arcjet errors are `{ error, message }`.
- **Style:** Prettier owns formatting (`eslint-config-prettier` turns off ESLint's conflicting rules; CI runs `npm run format:check`); rethrows pass `{ cause: error }`. 2-space indent, single quotes, semicolons, LF, `prefer-const`, arrow callbacks, `_`-prefixed unused args (ESLint + Prettier, `printWidth` 80).

## Adding a feature (checklist)

1. Model in `src/models/<name>.model.js`, then `npm run db:generate` and apply.
2. Zod schema in `src/validations/<name>.validation.js`.
3. Service in `src/services/<name>.service.js`.
4. Controller in `src/controllers/<name>.controller.js`, using the signup/signin pattern.
5. Router in `src/routes/<name>.routes.js`, mounted in `app.js` under `/api/<name>`.
6. Run `npm run lint`.

## Environments and config

`DATABASE_URL` is the only DB setting the app reads. `NEON_LOCAL_HOST`, set only in dev, makes `config/database.js` route the driver to `http://<host>:5432/sql` (Neon Local).

| File (git-ignored unless `.example`) | Used by                                                   | DB                                                       |
| ------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------- |
| `.env`                               | `npm run dev`, drizzle-kit (`drizzle.config.js` loads it) | Neon Cloud                                               |
| `.env.development` (+ `.example`)    | `docker-compose.dev.yml`                                  | Neon Local: `postgres://neon:npg@neon-local:5432/neondb` |
| `.env.production` (+ `.example`)     | `docker-compose.prod.yml`                                 | Neon Cloud `*.neon.tech`                                 |

Other variables: `PORT` (3000), `NODE_ENV`, `LOG_LEVEL`, `JWT_SECRET`, `ARCJET_KEY`, `ARCJET_ENV=development` (dev only), and for Neon Local `NEON_API_KEY`, `NEON_PROJECT_ID`, `PARENT_BRANCH_ID`.

Docker: dev publishes the app on 3000 and Neon Local on **host 5433** (5432 is taken by a local Postgres). Containers are `acquisitions-app-dev`, `acquisitions-neon-local` and `acquisitions-app` (prod). The production image runs as the `node` user with prod dependencies only and has a `/health` healthcheck. Every `up` in dev creates an ephemeral Neon branch, and `down` deletes it.

## Known issues and gotchas (check before debugging)

1. **Role-based rate limits never apply.** `security.middleware.js` runs before `authenticateToken`, so `req.user` is unset there and everyone is `guest` (5/min). The base `slidingWindow` in `config/arcjet.js` (10/min) also applies. The rule `name` uses single quotes, `'${role}-rate-limit'`, so it's a literal string, not a template.
2. **The production healthcheck may fail.** Arcjet runs before `/health`, and bot detection is `LIVE` in production, so Docker's `node fetch` probe can be blocked (403) and the container marked unhealthy. Consider mounting `/health` before `securityMiddleware`.
3. **`JWT_SECRET` falls back** to the hardcoded `'your_secret_key'` when unset (`utils/jwt.js`). Make startup fail instead.
4. **Anyone can self-register as admin:** `signupSchema` accepts `role: 'admin'`.
5. **Weak sign-up validation:** `signupSchema.email` isn't format-checked (`updateUserSchema` is) (`z.email()` missing); `name` of only spaces trims to `''` after `min(2)` passes.
6. **Duplicate-email race:** check-then-insert, so a concurrent duplicate hits the unique constraint and returns 500, not 409.
7. **Tokens aren't re-checked against the DB.** A role change or deletion by an admin takes effect for that user only when their JWT expires (up to 1 h).
8. **Cookie vs token mismatch:** the cookie lasts 15 min, the JWT 1 h. Sign-out only clears the cookie; tokens stay valid until expiry.
9. **The scripts migrate the wrong database.** `scripts/dev.sh` and `scripts/prod.sh` run `npm run db:migrate` on the host, which uses `.env`, not the env file of the stack being started. `prod.sh` also names a container `acquisition-app-prod` that doesn't exist (it's `acquisitions-app`) and says "Waiting for Neon Local". `dev.sh` runs compose in the foreground, so its final messages print only after shutdown.
10. **Docs are out of date:** README's "Quick setup" section and the Docker guide doc describe a `setup.sh` that has been removed in favour of `scripts/dev.sh` and `scripts/prod.sh`, and they show port 5432 for host access (now 5433).
11. **Inconsistent errors:** `users.controller.js` returns 500 itself instead of `next(error)`, and the middleware uses `console.error` instead of the logger.
12. **Unused dependencies:** `pcrypt` is never imported (likely a typo for bcrypt) and `@arcjet/inspect` is unused.
13. `.env.example` is git-ignored and may contain a real connection string. Don't commit it or copy from it.

## Working agreements for assistants

- Never print, commit or copy secrets from `.env*` files. Refer to variable names only.
- Prefer small, convention-following changes; keep the layers separate.
- After changes: run `npm run lint`. There are no tests, so verify endpoints with `curl` or a mocked-DB script, never against production data.
- Migrations: generate with drizzle-kit; never edit `drizzle/` by hand.
