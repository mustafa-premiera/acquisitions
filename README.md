# Acquisitions API

Express 5 API backed by **Neon Postgres** through Drizzle ORM and the Neon serverless driver.
It runs in Docker in two modes:

|                | Development                                        | Production                                           |
| -------------- | -------------------------------------------------- | ---------------------------------------------------- |
| Compose file   | `docker-compose.dev.yml`                           | `docker-compose.prod.yml`                            |
| Env file       | `.env.development`                                 | `.env.production`                                    |
| Containers     | `app` + `neon-local`                               | `app` only                                           |
| Database       | Ephemeral Neon branch via the **Neon Local** proxy | **Neon Cloud** (`*.neon.tech`)                       |
| `DATABASE_URL` | `postgres://neon:npg@neon-local:5432/neondb`       | `postgres://…@ep-….neon.tech/neondb?sslmode=require` |
| Docker target  | `development` (hot reload)                         | `production` (prod deps only, non-root, healthcheck) |

## How the database switch works

The app always reads one variable, `DATABASE_URL`. Which env file Compose loads decides its value:

```
docker-compose.dev.yml ──► .env.development ──► DATABASE_URL=postgres://neon:npg@neon-local:5432/neondb
                                                NEON_LOCAL_HOST=neon-local
                                                        │
                        app ──HTTP──► neon-local ──► Neon Cloud (ephemeral branch)

docker-compose.prod.yml ─► .env.production ───► DATABASE_URL=postgres://…@ep-….neon.tech/neondb
                                                        │
                        app ──HTTPS──────────────► Neon Cloud (production branch)
```

The serverless driver needs one extra setting to use Neon Local, so `src/config/database.js` checks `NEON_LOCAL_HOST`:

```js
if (process.env.NEON_LOCAL_HOST) {
  neonConfig.fetchEndpoint = `http://${process.env.NEON_LOCAL_HOST}:5432/sql`;
  neonConfig.useSecureWebSocket = false;
  neonConfig.poolQueryViaFetch = true;
}
```

`NEON_LOCAL_HOST` exists only in `.env.development`, so production never touches the proxy. Nothing is hardcoded in the image: `.dockerignore` keeps every `.env*` file out of it, and Compose injects the variables when the container starts.

## Quick setup

`setup.sh` does the steps below for you: it checks Docker, creates the env file from its example, generates a `JWT_SECRET`, asks for any missing keys, validates `DATABASE_URL` and starts the stack.

```bash
./setup.sh dev            # app + Neon Local (or: npm run setup:dev)
./setup.sh prod           # production container (or: npm run setup:prod)
./setup.sh dev down       # stop; deletes the ephemeral branch
./setup.sh dev logs       # follow logs
./setup.sh dev status     # show containers
./setup.sh prod migrate   # apply Drizzle migrations to the .env.production database
```

Secret prompts are hidden as you type, and answers are saved to the git-ignored env file. Run without a terminal (CI), it lists the missing values and stops instead of prompting.

## Prerequisites

- Docker Desktop (or Docker Engine with the Compose plugin)
- A Neon project, plus:
  - **API key**: Neon Console → Account settings → API keys
  - **Project ID**: Neon Console → Project settings → General
  - **Connection string** for production: Neon Console → Connect

## Local development with Neon Local

1. Create your env file:

   ```bash
   cp .env.development.example .env.development
   ```

   Fill in `NEON_API_KEY`, `NEON_PROJECT_ID`, `ARCJET_KEY` and a `JWT_SECRET`. Set `PARENT_BRANCH_ID` if you want to copy a branch other than the project's default. If your database isn't called `neondb`, change the name at the end of `DATABASE_URL`.

2. Start the app and the proxy:

   ```bash
   npm run docker:dev
   # = docker compose -f docker-compose.dev.yml up --build
   ```

   Neon Local creates a new branch from the parent. It is a full copy of the parent's schema and data, so you can't break the real database.

3. Check it's running:

   ```bash
   curl http://localhost:3000/health
   ```

   Edits under `src/` reload automatically, because the folder is mounted into the container and the app runs with `node --watch`.

4. Stop it:

   ```bash
   npm run docker:dev:down
   ```

   Neon Local deletes the ephemeral branch, and the next `up` starts from a fresh copy.

**Keeping data between runs.** Uncomment the `DELETE_BRANCH` and `volumes` lines on the `neon-local` service in `docker-compose.dev.yml`. Neon Local then keeps one persistent branch per Git branch. On macOS this mode needs Docker Desktop's **gRPC FUSE** file sharing, not VirtioFS.

**Connecting from your machine.** Port 5433 on the host (mapped to 5432 in the container, since 5432 is often taken by a local Postgres) is published, so host tools can reach the branch at `postgres://neon:npg@localhost:5433/neondb?sslmode=require`. The certificate is self-signed, so the client must not verify it.

## Production deployment with Neon Cloud

1. Create your env file on the server, or in your platform's secret store:

   ```bash
   cp .env.production.example .env.production
   ```

   Set `DATABASE_URL` to your Neon connection string, a strong `JWT_SECRET` (`openssl rand -hex 32`) and `ARCJET_KEY`. Do **not** set `NEON_LOCAL_HOST`.

2. Apply migrations to the production database:

   ```bash
   node --env-file=.env.production node_modules/.bin/drizzle-kit migrate
   ```

3. Build and start:

   ```bash
   npm run docker:prod
   # = docker compose -f docker-compose.prod.yml up --build -d
   ```

4. Check it:

   ```bash
   docker compose -f docker-compose.prod.yml ps   # STATUS shows (healthy)
   docker compose -f docker-compose.prod.yml logs -f app
   ```

There is no database container in production. Neon is serverless and managed by Neon, so the app reaches it over HTTPS.

**Other platforms.** The image doesn't depend on Compose. On ECS, Fly.io, Render, Kubernetes and similar, build the `production` target and pass the same variables through the platform's secrets:

```bash
docker build --target production -t acquisitions:latest .
docker run -d -p 3000:3000 \
  -e NODE_ENV=production -e PORT=3000 \
  -e DATABASE_URL="$DATABASE_URL" -e JWT_SECRET="$JWT_SECRET" -e ARCJET_KEY="$ARCJET_KEY" \
  acquisitions:latest
```

## Database migrations

- Change the schema in `src/models/`, then run `npm run db:generate` to create a SQL migration in `drizzle/`.
- Apply migrations to the Neon **parent** branch your dev setup copies from, using the command in production step 2 with that branch's connection string. Each new ephemeral branch then starts with the updated schema.

## Environment variables

| Variable                        | Dev            | Prod           | Purpose                                                 |
| ------------------------------- | -------------- | -------------- | ------------------------------------------------------- |
| `DATABASE_URL`                  | Neon Local URL | Neon Cloud URL | Database connection                                     |
| `NEON_LOCAL_HOST`               | `neon-local`   | unset          | Routes the driver through the proxy                     |
| `NEON_API_KEY`                  | ✓              | –              | Neon Local creates and deletes branches                 |
| `NEON_PROJECT_ID`               | ✓              | –              | Project to branch from                                  |
| `PARENT_BRANCH_ID`              | optional       | –              | Branch to copy; default is the project's default branch |
| `JWT_SECRET`                    | ✓              | ✓              | Signs auth tokens                                       |
| `ARCJET_KEY`                    | ✓              | ✓              | Arcjet security middleware                              |
| `ARCJET_ENV`                    | `development`  | unset          | Lets Arcjet accept local IPs                            |
| `PORT`, `NODE_ENV`, `LOG_LEVEL` | ✓              | ✓              | Runtime settings                                        |

Only the `.example` files are committed. `.gitignore` excludes `.env`, every real `.env.*` file, `logs/` and `.neon_local/`.

## Scripts

| Command                                            | What it does                                           |
| -------------------------------------------------- | ------------------------------------------------------ |
| `npm run docker:dev` / `docker:dev:down`           | Start or stop the app with Neon Local                  |
| `npm run docker:prod` / `docker:prod:down`         | Start or stop the production container                 |
| `npm run dev`                                      | Run on your machine without Docker, using `.env`       |
| `npm start`                                        | Run with plain Node (used inside the production image) |
| `npm run db:generate` / `db:migrate` / `db:studio` | Drizzle Kit                                            |
