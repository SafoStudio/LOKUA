# LOKUA deployment guide

LOKUA has three deployment options. The API is a long-running Express process with background jobs; the frontend is a server-rendered Next.js application. PostgreSQL requires PostGIS, images use S3-compatible storage, email uses SMTP, and Ollama provides the event assistant and text moderation.

| Option               | Applications                                                             | Data and services                                                                                                | Entry command                                             |
| -------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1. Local development | API and Web on the host with hot reload                                  | Docker infrastructure, separate development and test databases                                                   | `pnpm dev:local`                                          |
| 2. Managed services  | Render API and SSR Web on Vercel (or a separate Render Node web service) | Neon, Cloudflare R2, Brevo and private Ollama                                                                    | Provider deployment from Git                              |
| 3. Full Docker       | Compiled API and standalone Next.js images                               | Compose-managed PostgreSQL/PostGIS, MinIO, Ollama and backups; Mailpit locally or HTTPS and Brevo for public use | `pnpm docker:up` or the production Compose commands below |

All commands below run from the repository root unless a different directory is specified. The development and full Docker stacks have separate Compose projects and volumes. They use the same public local ports by default, so stop one before starting the other or configure alternate ports.

## 1. Local development

Install Git, Node.js 24, pnpm 12.16.1 and Docker Engine with Compose v2. Start Docker Desktop before running commands on Windows or macOS.

```sh
git clone <repository-url> LOKUA
cd LOKUA
pnpm dev:local
```

`dev:local` performs a frozen dependency install, copies `apps/api/.env.example` to `apps/api/.env` only if missing, starts PostGIS, the separate test database, pgAdmin, MinIO, Mailpit and Ollama, initializes the storage buckets and applies migrations to both databases. It then starts API and Web in parallel with hot reload. The first model download can be substantial (the Ollama image with its bundled model occupied about 11 GB in the tested environment).

| Local endpoint                | Purpose                  |
| ----------------------------- | ------------------------ |
| `http://localhost:5173`       | Web application          |
| `http://localhost:3003/ready` | API database readiness   |
| `http://localhost:3003/docs`  | Interactive API contract |
| `http://localhost:8025`       | Mailpit email inbox      |
| `http://localhost:5050`       | pgAdmin                  |
| `http://localhost:9001`       | MinIO console            |

After the initial setup, `pnpm dev` starts both applications without reinstalling or migrating. `pnpm api` and `pnpm web` start one application. Use `pnpm setup:local` for infrastructure setup only. Refresh demo scenarios with `pnpm --filter api demo:refresh` when needed; this preserves existing data.

Use Ctrl+C in the application terminal to stop the host processes. `pnpm local:stop` stops the infrastructure containers and preserves their volumes. To start the optional local daily backup service:

```sh
docker compose -f infra/docker/compose.yml --profile backup up -d db-backup
```

The local templates contain development credentials and placeholder Google credentials. Configure a real Google OAuth client and register the matching existing callback URI to exercise Google sign-in. Mailpit captures email without sending it externally. The development database and the integration-test database must remain separate.

## 2. Managed deployment across providers

### Provision resources

| Resource                | Provider                                                                                                            | Configuration                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| API and background jobs | [Render](https://render.com/docs/web-services)                                                                      | Long-running Node web service, `/ready` health check                                           |
| Web                     | [Vercel](https://vercel.com/docs/monorepos) or [Render Node web service](https://render.com/docs/deploy-nextjs-app) | Next.js SSR and external rewrites                                                              |
| Database                | Neon                                                                                                                | PostgreSQL with PostGIS; pooled runtime URL plus direct migration URL                          |
| Asset storage           | Cloudflare R2                                                                                                       | Private upload bucket and separate public cover assets                                         |
| Email                   | Brevo                                                                                                               | Verified sender domain and STARTTLS SMTP credentials                                           |
| AI                      | Private Ollama service                                                                                              | Build `docker/ollama/Dockerfile` from its directory; expose port 11434 only to the API network |
| TLS/DNS                 | Hosting providers and custom domains                                                                                | Final HTTPS web origin and backend origin                                                      |

Cloudflare Pages' static export does not run LOKUA's dynamic server rendering and rewrites. Cloudflare Workers can host Next.js with an adapter, which would require a separate compatibility migration. The configuration here uses the existing Next.js Node/server runtime. See the [Cloudflare Pages guide](https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/) and [Workers adapter guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/).

### Deploy the API

Create a Neon database, enable PostGIS and obtain both connection strings. Use the direct hostname for migrations and the pooled hostname for runtime queries. In R2, create the private `lokua-uploads` bucket and issue bucket-scoped credentials. Upload `infra/docker/event-covers/*.webp` to the `covers/` prefix of a separate public asset bucket. Configure that bucket's public HTTPS origin as the frontend's `PUBLIC_ASSETS_ORIGIN`.

[managed/render.yaml](managed/render.yaml) is the Render Blueprint template. Select it as the Blueprint path, or create a Node web service with the repository root as its working directory:

| Setting      | Value                                                           |
| ------------ | --------------------------------------------------------------- |
| Build        | `pnpm install --frozen-lockfile --prod=false && pnpm build:api` |
| Pre-deploy   | `pnpm --filter api m:run:prod`                                  |
| Start        | `pnpm start:api`                                                |
| Health check | `/ready`                                                        |
| Node         | 24.x                                                            |

The pre-deploy command is available on paid Render services. If the selected plan does not support it, run the compiled migration command once from a trusted deployment environment before releasing the API. Configure API variables from [managed/api.env.example](managed/api.env.example) in the provider's secret/environment settings. Generate independent JWT secrets and a stable image-signing secret; do not rotate them as part of ordinary deployments. Keep `LOCAL_SMTP_PORT` unset. Configure the Ollama endpoint on a private network and allow enough memory for the model. Render supplies the runtime HTTP port.

### Deploy the Web application

Import the repository into Vercel. Select `apps/web` as the project root, choose the Next.js preset, Node 24, and let the monorepo installer use the root pnpm lockfile. Build command `pnpm build` runs the Web package's Next.js build; keep the default Next.js output. Set the values in [managed/web.env.example](managed/web.env.example) before the first production build.

Alternatively, deploy Web as a separate Render Node web service with repository root, build `pnpm install --frozen-lockfile --prod=false && pnpm build:web`, start `pnpm --filter web start:hosted`, and health check `/ready`. Render supplies `PORT` for `start:hosted`.

For example, with Web at `https://events.example.com` and the API at `https://api.example.com`, set Web `API_ORIGIN=https://api.example.com`, `SITE_URL=https://events.example.com`, and API `APP_URL=CLIENT_URL=https://events.example.com`. The browser uses the Web origin for proxied API paths, cookies, signed image links and Google OAuth. Register `https://events.example.com/api/v1/auth/google/callback` in Google Cloud, use the Web hostname for `WEBAUTHN_RP_ID`, and ensure `WEBAUTHN_ORIGIN` and `GOOGLE_SUCCESS_REDIRECT` use the Web origin. Direct API access remains available for server-to-server calls and readiness checks.

Validate forwarded IPs through the selected proxy chain before launch. Verify Google, passkeys, Brevo delivery, uploads and image redirects, the 60-second assistant request, SSR/canonical links, and private route isolation on the actual HTTPS deployment. Create daily database backups with seven-day retention using provider-supported backups or an independent scheduled `pg_dump` job, and verify a restore. Keep each environment's database, storage buckets, credentials and OAuth callbacks separate.

## 3. Full application in Docker

### Local full-stack container deployment

Only Docker with Compose v2 is required; Node and pnpm on the host are optional. Clone the repository and run either the root shortcut or the raw Docker command:

```sh
pnpm docker:up
```

```sh
docker compose -f infra/docker/compose.app.yml --profile local-mail up -d --wait
```

On an update, run `docker compose -f infra/docker/compose.app.yml build api web` before the raw startup command. The `pnpm docker:up` shortcut already performs this step.

[docker/Dockerfile](docker/Dockerfile) builds the API from TypeScript and the frontend using Next.js standalone output. The runtime images execute as a non-root user. [docker/compose.app.yml](docker/compose.app.yml) initializes MinIO buckets, runs compiled migrations once before starting the API, waits for database and Ollama health, and waits for Web readiness. The first launch builds the Ollama image if absent, and later application builds reuse it. PostgreSQL, object storage, backup files and Mailpit have named volumes.

Open `http://localhost:5173`; API docs are at `http://localhost:3003/docs`, Mailpit at `http://localhost:8025` and MinIO at `http://localhost:9001`. API and storage use Docker DNS internally. Presigned browser URLs use the public loopback storage address. The database is reachable from Compose services and via `docker compose exec db psql -U lokua -d lokua`. The HTTP preview uses development mode for local email and demo seeds, with host ports bound to loopback.

Set the optional `LOKUA_WEB_PORT`, `LOKUA_API_PORT`, `LOKUA_STORAGE_PORT`, `LOKUA_MINIO_CONSOLE_PORT` and `LOKUA_MAIL_PORT` environment variables to avoid conflicts. The Web and storage public URLs follow those port overrides unless `LOKUA_SITE_URL` or `LOKUA_STORAGE_URL` is explicitly set. Rebuild Web when changing its site origin. Run `pnpm docker:ps` to check all services, `pnpm docker:logs` to follow logs, `pnpm docker:stop` to stop or `pnpm docker:down` to remove containers while retaining volumes.

Set `NOMINATIM_BASE_URL` when an authorized forward/reverse geocoding provider is available. Without it, the existing catalog and map workflows remain available and address geocoding is disabled. The same configuration applies to the managed and public self-hosted deployments.

### Public self-hosted deployment

Use a Linux server with Docker and Compose v2.24.4 or newer. Point two DNS names at the server (the Web site and public signed-media endpoint), allow TCP 80/443 and optionally UDP 443, and configure a verified Brevo sender plus Google OAuth credentials. PostgreSQL, MinIO, Ollama and API are accessible only on the Compose network. The production overlay switches to secure cookies, production migrations without demo seeds, private database and storage connections, HTTPS public URLs and Caddy ingress. Mailpit is excluded because this deployment delivers real email through Brevo.

Copy [docker/production.env.example](docker/production.env.example) to `infra/docker/.env.production`, enter real values, and keep it outside version control. Generate independent hexadecimal secrets, including the URL-safe database password, using `openssl rand -hex 32` for each value. Use `https://events.example.com` and `https://media.example.com`-style origins without trailing slashes or paths. Preserve the database password and signing secrets during updates.

```sh
docker compose --env-file infra/docker/.env.production -f infra/docker/compose.app.yml -f infra/docker/compose.app.production.yml build api web
docker compose --env-file infra/docker/.env.production -f infra/docker/compose.app.yml -f infra/docker/compose.app.production.yml up -d --wait
```

The overlay requires production credentials, uses a separate project name and storage volumes, and removes local API/Web/MinIO host port mappings. Caddy obtains TLS certificates and serves both origins. It routes browser API calls and map requests directly to the API, preserving the one-hop trusted proxy configuration. The storage origin accepts signed image reads and public cover reads. Do not expose the MinIO console or Ollama port directly. Private Docker database connections use explicit `DATABASE_SSL_MODE=disable`; use verified database TLS if connecting to a remote database.

For updates, pull the selected Git revision and run the two deployment commands again. For backup verification in the full local stack:

```sh
docker compose -f infra/docker/compose.app.yml run --rm db-backup --once
docker compose -f infra/docker/compose.app.yml run --rm db-backup --verify
```

The scheduled backup service writes one PostgreSQL archive per day and retains seven days. The restore drill uses a temporary database. Use the same production overlay and env-file flags for production backups. Replicate database backups and MinIO data to independent encrypted storage; named volumes depend on the Docker host. Review the image-cleanup dry run and production health before allowing public traffic. Never use `down -v` for a normal stop or update.

## Command reference

| Command from repository root                                   | Result                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `pnpm dev:local`                                               | Install, initialize and start both host applications                      |
| `pnpm setup:local` / `pnpm dev`                                | Initialize infrastructure only / start both prepared applications         |
| `pnpm api` / `pnpm web`                                        | Start an individual development server                                    |
| `pnpm local:stop`                                              | Stop local infrastructure, retain volumes                                 |
| `pnpm build` / `pnpm build:api` / `pnpm build:web`             | Build all applications or one package                                     |
| `pnpm start:api` / `pnpm start:web`                            | Run the built API or Web locally                                          |
| `pnpm check:api` / `pnpm check:web`                            | Package quality checks                                                    |
| `pnpm test:api` / `pnpm test:web`                              | API test suite or Web unit/contract tests                                 |
| `pnpm --filter api m:run` / `pnpm --filter api m:run:prod`     | Source / compiled migrations                                              |
| `pnpm --filter api demo:refresh`                               | Refresh local demo scenarios                                              |
| `pnpm --filter api benchmark:reads`                            | Measure public read latency                                               |
| `pnpm --filter web smoke:browser`                              | Browser smoke checks with configured Chromium executable                  |
| `pnpm docker:up` / `pnpm docker:ps` / `pnpm docker:logs`       | Build and start the full Docker stack, inspect services, follow logs      |
| `pnpm docker:config` / `pnpm docker:stop` / `pnpm docker:down` | Validate Compose config, stop, or remove containers while preserving data |

See [API operational documentation](../apps/api/README.md) and [Web architecture and commands](../apps/web/README.md) for package-level details.
