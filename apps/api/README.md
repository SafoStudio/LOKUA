# LOKUA API

Backend for event management

## Stack

- **Runtime:** Node.js 24, TypeScript 5.9, ESM (`"type": "module"`)
- **HTTP:** Express 5
- **Database:** PostgreSQL 16, TypeORM (migrations, `synchronize` disabled)
- **Validation:** Zod 4
- **Authentication:** JWT (`jose`), bcrypt, Google OAuth, WebAuthn (passkeys)
- **Email:** nodemailer + Brevo SMTP
- **Storage:** S3-compatible (`@aws-sdk/client-s3`) — MinIO locally, Cloudflare R2 in production
- **Logging:** pino + pino-http
- **Testing:** Vitest 5 + Supertest
- **Package manager:** pnpm

## Architecture

LOKUA is a modular monolith with Clean Architecture layers and ports and adapters. The [architecture guide](docs/README.md) covers module boundaries, transaction flows and PostgreSQL relationships.

## Requirements

- Node.js 24.x LTS (including matching `@types/node` 24)
- pnpm 12.16.1 (pinned in the workspace `packageManager` contract)
- Docker + Docker Compose

## Environment variables

Copy `.env.example` to `.env` and fill in the values:

```bash
cp apps/api/.env.example apps/api/.env
```

Required variables:

Variable Description

#### NODE_ENV _development / production / test_

#### PORT _API port (default 3003)_

#### APP_URL _Public API URL_

Use the browser-facing HTTPS origin that serves the API paths in production; account email links, image URLs and OAuth callback validation use this origin. When the Web server proxies `/api/v1/*`, this is the public Web origin.

#### BIND_HOST _Network interface_

`BIND_HOST` defaults to `127.0.0.1` locally and `0.0.0.0` in production. Render requires
the service to listen on `0.0.0.0:$PORT`; set `BIND_HOST=0.0.0.0` in its environment.

#### TRUST_PROXY_HOPS _Trusted reverse-proxy hops_

`TRUST_PROXY_HOPS` defaults to `0` locally. In the Render deployment described below, set it
to `1`: Render's ingress appends the client address to `X-Forwarded-For`, and Express then uses
the address nearest the trusted proxy. Do not set this to `true` or increase the hop count without
checking the actual ingress path. A different hosting provider must set the count to match its
proxy chain. In production, startup validation rejects `0`.

Most HTTP rate limits use fixed windows in each API process. Authentication limits are shared
across API replicas through PostgreSQL. Geocoding separately coordinates its upstream request
limit across replicas.

#### CLIENT_URL _Client URL (CORS + redirects)_

Use the public frontend origin. OAuth success redirects and the WebAuthn origin must use this origin in production.

#### DATABASE_URL _PostgreSQL connection string (runtime)_

#### DATABASE_URL_DIRECT _Direct URL for migrations in production (Neon). Optional locally_

#### NOMINATIM_BASE_URL _Nominatim-compatible geocoding endpoint_

Configure the address of a geocoder authorized to process your application's address and coordinate queries.
When unset, forward and reverse geocoding are unavailable. Location storage and catalog searches are independent of this setting.
The API coordinates requests across replicas. `NOMINATIM_MIN_INTERVAL_MS` defaults to 1000
and accepts 1 to 60000 ms. Set it to the interval authorized for the configured provider. See the
[OSMF public Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) for restrictions on the public instance.

Forward results expire after 24 hours. The database stores the result and a hash scoped to
the provider endpoint. Reverse results stay in process memory for 30 seconds, up to 256 keys.
Provider logs record status and timing without the query. Busy responses include `Retry-After`.

### Location privacy and migration

Deploy `1795784659677-ProtectGeodata` together with the updated API and deletion worker.
Stop old workers before migrating. This clears the previous geocoding cache, drops the original
query column and removes private addresses already detached from their owners. Rolling back
restores the column but cannot restore deleted data.

Each account can own up to 500 private locations. The server derives their public point
from the city center. A draft may reference a public venue without removing it from search.
Once published, an offline event protects its current venue and snapshot while the references
exist, including after cancellation or completion. Event cards apply their own viewer permissions.
At final account deletion, unused private venues are deleted. Referenced venues and snapshots
retain city-level data, with names replaced by the city, addresses cleared and precise points removed.

#### JWT_ACCESS_SECRET / JWT_REFRESH_SECRET _Secrets (≥ 32 chars)_

Generate two independent secrets for production. The API rejects matching values and the development values from `.env.example` at production startup.

#### JWT_ACCESS_TTL / JWT_REFRESH_TTL _Token TTLs (15m / 7d)_

#### GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI / GOOGLE_SUCCESS_REDIRECT _Google OAuth_

#### WEBAUTHN_RP_ID / WEBAUTHN_RP_NAME / WEBAUTHN_ORIGIN _WebAuthn (passkeys)_

#### BREVO_SMTP_USER / BREVO_SMTP_KEY / BREVO_SENDER_EMAIL _Email_

#### STORAGE_ENDPOINT / STORAGE_REGION / STORAGE_BUCKET _S3 (MinIO/R2)_

#### STORAGE_ACCESS_KEY_ID / STORAGE_SECRET_ACCESS_KEY _S3 credentials_

Set `STORAGE_IMAGE_SIGNING_SECRET` to a stable secret of at least 32 characters in
production. For a new installation, generate a random secret. When upgrading an installation
that signed existing media URLs with `JWT_ACCESS_SECRET`, copy the exact previous JWT secret
into `STORAGE_IMAGE_SIGNING_SECRET` before deploying. Keep the image signing secret unchanged
when rotating the JWT secret. Development falls back to `JWT_ACCESS_SECRET` when the image
signing secret is unset.

The account deletion worker lists and deletes objects under `images/<userId>/`. The storage
credentials need bucket listing and object deletion access for that prefix. Configure lifecycle
rules for retained object versions if the bucket uses versioning.

Account recovery emails link to `CLIENT_URL/account/restore#token=...`. That client page reads the
fragment and posts the token to `/api/v1/auth/account/restore`. After a successful response, the
user signs in again.

Email change links open `CLIENT_URL/account/confirm-email#token=...`. The client sends the
fragment token to `POST /api/v1/auth/change-email/confirm` with the current user's session.
For account creation, send `termsAccepted: true` with password registration and passkey signup
verification. For Google signup, start OAuth with `?termsAccepted=true` after consent.

For the interests section, request `GET /api/v1/events?byInterests=true` with an authenticated
session after onboarding. Active interests match normalized category and event-tag keys. Those
keys are initialized from the original labels, so renaming a category, interest, or tag does not
silently change existing matches. The map accepts the same filter.

Hidden event locations use district centers. The Kyiv seed uses the
[UNICEF GIS KyivDistricts layer](https://gis.unicef.org/server/rest/services/Hosted/KyivDistricts/FeatureServer/0).
If no district can be resolved, the API uses the city center.

#### STORAGE_FORCE_PATH_STYLE _true for MinIO, false for R2_

#### STORAGE_SIGNED_URL_TTL _Signed URL TTL (default 900 s)_

#### STORAGE_MAX_UPLOAD_BYTES _Max upload size (default 10 MiB)_

_Env is validated by Zod at startup — the process exits with an error log on invalid values._
Production validation requires HTTPS for public API/client, OAuth/WebAuthn and signed-storage URLs, checks matching callback and WebAuthn origins, requires a direct migration URL and rejects local SMTP. Managed deployments retain Cloudflare R2 and database TLS requirements. The explicit `DEPLOYMENT_MODE=self-hosted` configuration permits private-network PostgreSQL and MinIO in Docker with a separate HTTPS `STORAGE_PUBLIC_ENDPOINT`. `DATABASE_SSL_MODE` defaults to `require` in production and `disable` locally. `LOCAL_SMTP_HOST` defaults to loopback and selects the Mailpit hostname in the local Compose network when `LOCAL_SMTP_PORT` is set.

## Local development

From the repository root, run:

```bash
pnpm dev:local
```

This installs dependencies, builds and starts the Docker services including Ollama, initializes the storage buckets, and applies migrations to both local databases before starting API and Web in watch mode. The first Ollama build downloads the model weights. Use `pnpm setup:local` for setup alone, `pnpm dev` to restart both applications or `pnpm api` to restart the API against prepared local services. Setup preserves an existing `apps/api/.env`.

| Local service        | Address                                                                          |
| -------------------- | -------------------------------------------------------------------------------- |
| API / Scalar         | [API health](http://localhost:3003/health), [Scalar](http://localhost:3003/docs) |
| PostgreSQL / PostGIS | Port 5432 for `lokua`, port 5433 for `lokua_test`                                |
| pgAdmin              | http://localhost:5050                                                            |
| MinIO                | Port 9000 for S3, port 9001 for the console                                      |
| Mailpit              | Port 1025 for SMTP, http://localhost:8025 for the inbox                          |
| Ollama               | http://127.0.0.1:11434                                                           |

The Compose initializer creates `lokua-uploads` and `lokua-uploads-test`. Keep `LOCAL_SMTP_PORT=1025` for local delivery to Mailpit. Docker runs the infrastructure services and Node.js runs the API on the host.

## Migrations

TypeORM, synchronize: false. All schema changes go through migrations.

```
pnpm --filter api m:gen <Name>   # generate a migration from entity ↔ DB diff
pnpm --filter api m:run          # apply
pnpm --filter api m:revert       # revert the last one
pnpm --filter api m:show         # list applied/pending
pnpm --filter api m:drop         # drop the schema (dev only!)
```

Migrations live in src/db/migrations/. In dev TypeORM reads .ts directly; in production it runs compiled .js from dist/.

## Local PostgreSQL backups

The optional Compose `backup` profile uses the same PostgreSQL/PostGIS major version as the database. Run from the repository root:

```bash
docker compose -f infra/docker/compose.yml --profile backup up -d db-backup
docker compose -f infra/docker/compose.yml --profile backup run --rm db-backup --once
docker compose -f infra/docker/compose.yml --profile backup run --rm db-backup --verify
```

The service creates a custom-format archive per UTC day, checks its table of contents, and publishes it atomically to the `lokua_pgbackups` volume. It retries failures every five minutes and removes archives older than seven days after a successful backup. `--verify` restores today's archive into a uniquely named temporary database, checks the restored user and event tables, and removes the temporary database on exit. It requires database creation privileges.

For stage, use dedicated database credentials, encrypted persistent backup storage independent of the primary database host, and an isolated restore target. Monitor backup failures and perform regular restore drills. A local Docker volume protects against database corruption or accidental schema changes but depends on the local host.

## Demo data

From the repository root, after configuring `apps/api/.env` and starting local PostgreSQL:

```bash
pnpm --filter api m:run
pnpm --filter api demo:refresh
```

Run `pnpm --filter api demo:refresh` again before a manual product check whenever the feed needs
fresh examples. Restarting the API or rerunning migrations does not refresh dates. This command
is manual; it is not part of API startup, a scheduler, or deployment.

The command **adds missing current examples and preserves existing data**. It does not delete
events, move their dates, reset passwords, or overwrite profiles. Historical migration seeds and
events created or edited by hand remain in place. Existing demo accounts receive missing demo
interest links, without removing their other interests.

Each scenario has a reserved `demo-*` tag and one of three demo organizers. If a matching usable
example still exists, the command skips it. Once it expires or changes status, the command can
add a fresh example. Repeating immediately creates no duplicate events. Keep the `demo-*` tags
if you want the command to recognize those examples; changing a tag or scenario status may
cause a replacement to be added. History intentionally grows over time.

Dates are calculated from the command's current time. Calendar-day and weekend examples use
`Europe/Kyiv`; relative examples use elapsed hours/days. The initial set has 23 scenarios:

| Scenario      | Examples                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Upcoming      | In three hours, tomorrow, the weekend, and in 7, 14 and 30 days                                                             |
| Participation | FREE and REQUEST, approved and pending participants, rejected applications, voluntary withdrawal, a FULL event              |
| Visibility    | Kyiv, Lviv and Odesa; online/offline; free/paid; 16+/18+; a moderation-hidden event and report                              |
| Lifecycle     | An ongoing event, completed events from 1, 3 and 10 days ago, a draft without dates, a cancelled event                      |
| Related data  | Discussion threads, archived comments, reviews, organizer replies, pinned reviews, tags, interests and in-app notifications |

The newly created locations belong to their event organizers. Exact addresses and online links
remain subject to the normal API access rules. Offline scenarios use representative meeting
points. Refresh replaces the old reserved scenarios' placeholder venues and their snapshots
in place. Public map markers use district centers when available and otherwise city centers.
Photos are not generated or uploaded. Existing legacy seeds are preserved as-is, including any
old incomplete examples; use the new `demo-*` scenarios for current product checks.

Demo logins use these emails. **New accounts** have password `LokuaDemo2026!`; existing passwords
are preserved, including passwords changed manually:

| Email                                                                   | Purpose                                                                |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `user@lokua.test`                                                       | Adult participant across the scenarios; the historical demo user       |
| `host-kyiv@lokua.test`, `host-lviv@lokua.test`, `host-odesa@lokua.test` | Organizers: applications, drafts, replies, history and ratings         |
| `anna@lokua.test`, `bohdan@lokua.test`                                  | Other participants and application states                              |
| `teen16@lokua.test`, `teen14@lokua.test`                                | Age visibility and participation checks; age is set when first created |
| `admin@lokua.test`, `moderator@lokua.test`                              | Staff accounts; normal role restrictions still apply                   |

Local migrations also create the administrator `admin@lokua.com` with password `12345678`
in the loopback development databases `lokua` and `lokua_test`.

The command reads `DATABASE_URL_DIRECT` when set, otherwise `DATABASE_URL`, from the API package
environment. It rejects `NODE_ENV=production`, remote hosts, and database names other than
`lokua` or `lokua_test`. Normal product data should be created with your own account, rather than
repurposing the reserved demo identities.

The refresh runs in one transaction and serializes concurrent refreshes. It respects the
organizer's upcoming-event limit, including manually created events. Output lists added event
IDs and scenarios skipped because an organizer has reached that limit. Let events finish or
cancel unneeded upcoming events, then run the command again. If a required category/city is
inactive, or a reserved demo account's email, role or eligibility changed, the command stops and
rolls back instead of overwriting those changes; restore the required configuration first.

For a completely clean disposable local environment, use the separate database reset workflow
below. `demo:refresh` never resets a database. These commands destroy the selected schema:

```bash
pnpm --filter api m:drop
pnpm --filter api m:run
pnpm --filter api demo:refresh
```

Check the configured local target before using `m:drop`. Automated tests continue to use their
own fixtures and fixed clocks in `lokua_test`; they do not rely on live demo dates.

## Testing

Test database is lokua_test (container lokua-db-test, port 5433), separate from the dev database lokua.

```
# Start the test database (if not running)
docker compose -f infra/docker/compose.yml up -d db-test

# Run all tests
pnpm --filter api test

# These suites do not initialize or connect to PostgreSQL
pnpm --filter api test:unit
pnpm --filter api test:api

# Serial PostgreSQL suites with dedicated test database validation and migrations
pnpm --filter api test:integration

# Watch mode
pnpm --filter api test:watch

# Typecheck (no emit)
pnpm --filter api typecheck
```

Test layout:

```
tests/
├── unit/          # use cases, adapters, presentation helpers — on mocks
├── api/           # HTTP tests via supertest + createTestApp() (mocks)
└── integration/   # real lokua_test (repositories, transactions, cascades)
```

### Quick diagnostics

| Command                               | Checks                                                                                                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter api check:db`          | Reads `DATABASE_URL`. Checks connectivity, PostGIS, UUID support, applied migrations, and required columns and indexes in a read-only transaction. Add `--test` to check `TEST_DATABASE_URL` or local `lokua_test`. |
| `pnpm --filter api check:media`       | Uses local, generated images to check JPEG, PNG and WebP decoding, EXIF orientation, resizing, metadata stripping and invalid input. No object storage is needed.                                                   |
| `pnpm --filter api smoke:events`      | Checks health, OpenAPI, access, feed, map and guest privacy on its own test API. Set `SMOKE_EVENT_ID` to require a particular public test event.                                                                    |
| `pnpm --filter api smoke:onboarding`  | Confirms a test account, uploads a profile photo, completes onboarding and verifies logout.                                                                                                                         |
| `pnpm --filter api smoke:lifecycle`   | Runs the complete event lifecycle from registration to public review.                                                                                                                                               |
| `pnpm --filter api typecheck:scripts` | Type-checks the scripts with the API's ES2022 and NodeNext settings.                                                                                                                                                |

Each diagnostic exits with a nonzero status on failure. The HTTP smoke check explicitly reports when it skips event detail because the feed is empty.

#### Full event lifecycle smoke

From the repository root, run `pnpm setup:local` to install dependencies, copy the API
environment template if needed, start Docker services, initialize buckets and migrate both
local databases. This command targets the local Compose stack and preserves an existing `.env`.
Run `pnpm smoke:lifecycle` from `apps/api` or `pnpm --filter api smoke:lifecycle` from the root.
The command starts and stops its own API on `127.0.0.1:3004`, with local SMTP and the
`lokua-uploads-test` bucket. All three smoke commands use this same isolated test API.

The database defaults to `localhost:5433/lokua_test` with the standard local test credentials.
Set `SMOKE_LIFECYCLE_DATABASE_URL` or `TEST_DATABASE_URL` if your local test connection differs.
Use `SMOKE_LIFECYCLE_PORT` if port 3004 is occupied. The
[Mailpit HTTP API](https://mailpit.axllent.org/docs/api-v1/) defaults to `http://127.0.0.1:8025`
and can be set with `SMOKE_MAILPIT_URL`.

The script creates and confirms two accounts, uploads test photos, completes onboarding, and
publishes a request-only event. It checks approval and link visibility, moves its fixture's
schedule into the past, and waits for the API worker to complete the event before posting a review.
The accounts, images, email, and event remain in the test environment for inspection.

- vitest.config.ts uses fileParallelism: false to avoid TRUNCATE deadlocks in parallel integration files.
- Integration tests apply migrations once via `global-setup.ts` and require a loopback connection to `lokua_test`.

## OpenAPI and Scalar

The spec is assembled from docs/openapi/paths/_.yaml (one file per module) and docs/openapi/components/schemas/\**/_.yaml (one file per schema).

- loader — src/docs/openapi.loader.ts;
- builder — openapi.builder.ts.

To add a new module with HTTP endpoints, create paths/<module>.yaml and the schemas under components/schemas/ — they are picked up automatically.

### Production / deployment

Target infrastructure:

Backend: Render (long-lived Node.js, TCP to the DB)

Database: Neon (PostgreSQL)

Storage: Cloudflare R2 (S3-compatible)

Frontend: Vercel Next.js SSR, or a separate Render Node web service

The [infrastructure guide](../../infra/README.md) contains provider templates and the full Docker deployment, including the self-hosted HTTPS configuration.

_Neon Runtime — pooled connection string (-pooler in the host) + ?sslmode=require&connect_timeout=10. PgBouncer runs in transaction mode, so the TypeORM client pool in data-source.ts is capped at 10._

_Migrations — direct connection string (no -pooler), because TypeORM migrations use session-level operations that PgBouncer in transaction mode does not support._

Create separate local and production environments. Keep `apps/api/.env` local and ignored by Git;
put production values in the Render service's Environment settings. Do not copy the local `.env`
to Render or use a single variable to switch its database and storage endpoints.

In Render set:

- NODE_ENV=production
- PORT is provided by Render
- BIND_HOST=0.0.0.0
- TRUST_PROXY_HOPS=1
- APP_URL=https://<frontend-domain> (public browser-facing origin through the API rewrite)
- CLIENT_URL=https://<frontend-domain>
- DATABASE_URL=<pooled>
- DATABASE_URL_DIRECT=<direct>
- Google redirect URI: `https://<frontend-domain>/api/v1/auth/google/callback`
- Google success redirect and `WEBAUTHN_ORIGIN`: the frontend origin
- `WEBAUTHN_RP_ID`: frontend hostname or its parent domain
- Brevo SMTP credentials and sender address
- R2 bucket credentials, stable `STORAGE_IMAGE_SIGNING_SECRET`, and `STORAGE_FORCE_PATH_STYLE=false`

Use distinct production JWT secrets and a stable image signing secret. Verify the sender domain
with Brevo (including its SPF/DKIM records) before sending account emails. Confirm the Render
health check at `/ready`. In a staging deployment, verify that requests from different clients
produce distinct `req.ip` values and that a caller-supplied `X-Forwarded-For` value cannot replace
the address added by Render.

Build the API, then run production migrations with the direct URL selected by the dedicated
migration data source (no shell-specific environment assignment needed):

```
pnpm --filter api build
pnpm --filter api m:run:prod
```

Run once per deploy, using the same production environment variables. Configure these commands
as the Render build and pre-deploy commands where available, or run the migration command manually
after building and before sending traffic to the new release. The runtime continues to use the
pooled `DATABASE_URL`; migration commands use `DATABASE_URL_DIRECT`.

Cloudflare R2

- STORAGE_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com
- STORAGE_REGION=auto
- STORAGE_FORCE_PATH_STYLE=false

_Bucket — same as local (lokua-uploads) or a dedicated production bucket._

Use a dedicated production bucket and an R2 API token scoped to it with the object read/write
and list permissions needed by the API and account-deletion cleanup. The API currently uploads
through the backend and serves reads via short-lived signed URLs; bucket CORS is only needed if
the browser later uploads/downloads directly from R2. If that flow is added, restrict CORS to the
deployed frontend origin and the exact methods and headers used by the browser.

Render

- Build: pnpm install --frozen-lockfile --prod=false && pnpm build:api
- Start: pnpm --filter api start (runs dist/server.js)

_Render Health Check Path: /ready_

`/health` remains a lightweight liveness probe. `/ready` checks PostgreSQL using one shared,
bounded connection probe (1000 ms connect/query limits, 750 ms statement limit, 1500 ms HTTP
deadline). It returns 503 on failure, timeout or shutdown. SMTP, S3 and Ollama are not mandatory
readiness dependencies. Set Render's Health Check Path to `/ready` before rollout; use `/health`
only for process liveness checks. During a database outage `/ready` must return 503 and the
hosting monitor must stop treating that instance as ready.

Image uploads use a PostgreSQL limit of 10 requests per user per minute and two active uploads
per process, with no waiting queue. These are provisional limits: each 20-million-pixel RGBA
input alone can occupy roughly 80 MB, excluding Sharp working memory and encoded buffers.
Measure peak RSS and latency on the target instance before increasing concurrency.

Image cleanup scans at most 100 objects per minute and preserves all profile, onboarding,
event cover and media references, including drafts and copies. The provisional grace period is
24 hours. Historical `audit_logs.before_state/after_state.mainPhotoUrl` references also retain
objects conservatively until the owner specifies a different audit-retention policy.
`STORAGE_IMAGE_CLEANUP_DRY_RUN=true` is the default and only reports counts.
Set it to `false` after reviewing dry-run results in the intended environment. Cleanup commits
a per-key tombstone before S3 deletion; attachment triggers share its advisory lock. Retained
tombstones prevent late attachment even after successful or partially failed deletion. Failed
deletions are retried. Only managed `images/.../*.webp` keys are eligible; other bucket content
is outside this lifecycle. No S3 lifecycle age rule is required.

Signup and password reset requests always append an encrypted job to the same PostgreSQL outbox,
without account lookups or SMTP in the HTTP path. The worker checks eligibility and atomically
creates the proof and prepares that job before sending. Ineligible requests are completed with
their ciphertext erased. Newer reset requests supersede older queued requests; an opaque keyed
recipient identifier lets workers order them without storing plaintext addresses.
Requests accepted before a subsequent session revocation, email change or account status change
cannot create a new reset proof after that security change.
Emails are delivered with
8 attempts, exponential backoff capped at one hour, and a five-minute lease. HTTP does not wait
for SMTP. Payloads use AES-256-GCM with a domain-separated HKDF key derived from
`JWT_REFRESH_SECRET`; rotating that root makes pending ciphertext unreadable, so allow the
one-hour maximum proof lifetime to drain before a planned rotation. Payloads are erased on
completion, expiry, revocation or terminal failure. Delivery is at-least-once; a revocation
concurrent with an already-started SMTP operation may still deliver an unusable link. Proof
consumption always validates current state. This removes account-dependent HTTP branches;
network latency is not promised to be constant. Deploy migrations 1795784659668–1795784659669 with old workers
stopped: they cannot process intake-only jobs. Existing prepared deliveries retain their proofs
and ciphertext. Rolling this migration back discards unprepared requests, which users can retry.

`DB_LOGGING=true` enables opaque per-process query-operation hashes at debug level (`LOG_LEVEL=debug`).
SQL text, parameters, exception messages/details and stacks are excluded from error logging.

_Graceful shutdown: server.ts handles SIGTERM/SIGINT — closes the HTTP server, waits for in-flight requests, closes DataSource, and forces exit after 10 s._

| Script         | Description                                   |
| -------------- | --------------------------------------------- |
| `dev`          | `tsx watch src/server.ts`                     |
| `build`        | `tsc` → `dist/`                               |
| `start`        | `node dist/server.js`                         |
| `test`         | Vitest (run once)                             |
| `test:watch`   | Vitest (watch mode)                           |
| `lint`         | ESLint                                        |
| `lint:fix`     | ESLint with `--fix`                           |
| `format`       | Prettier write                                |
| `format:check` | Prettier check                                |
| `typecheck`    | `tsc --noEmit -p tsconfig.test.json`          |
| `m:gen`        | Generate a migration (dev)                    |
| `m:run`        | Apply migrations (dev)                        |
| `m:revert`     | Revert the last migration (dev)               |
| `m:drop`       | Drop the schema (dev only!)                   |
| `m:show`       | List applied/pending migrations (dev)         |
| `m:run:prod`   | Apply migrations in production (from `dist/`) |

## Report handling and account moderation

Apply migration `1795784659678-ModerationHistory` before deploying the new API.
The only new index enforces one open report per reporter and target across all writers.
Existing duplicate open reports cause migration failure. Review those cases first using

```sql
SELECT reporter_id, object_type, object_id, count(*)
FROM reports WHERE status IN ('NEW', 'IN_PROGRESS')
GROUP BY reporter_id, object_type, object_id HAVING count(*) > 1;
```

Starting a report assigns it to the administrator. To take over an in-progress case,
another administrator posts a reason to `/api/v1/admin/reports/{id}/takeover`.
Only the assignee can close an assigned case. Hiding content can resolve a new report
in one transaction. After restoration, a closed case cannot authorize another hide.
Inspection returns `contentChanged` by comparing hashes of the displayed fields.
A missing target or historical hash yields null. The original content cannot be recovered
from the hash. Assignment and resolution metadata remain null for unknown historical values.

Administrators may block peers. Self-blocking and self-correction of birth dates are forbidden.
Both account rows are locked in UUID order and the acting administrator must remain active.
Automatic unblocks record a SYSTEM audit entry with a null actor ID. Once such entries
exist the down migration refuses to restore a mandatory human actor. Preserve the journal
and deploy a forward migration if schema changes are needed.

## Automated text moderation

Text moderation uses the existing local `qwen3:1.7b-q4_K_M` model. Apply migrations with
`pnpm --filter api m:run` and restart the API. It is active when `ASSISTANT_OLLAMA_URL`
is configured and `CONTENT_MODERATION_MODE=enforce` (the default). Set the mode to `off`
to disable it explicitly. In enforce mode a missing URL returns 503 for writes requiring text checks. Once active,
an unavailable model, invalid model response or exhausted shared inference capacity
returns 503 and prevents the write; it does not approve unchecked content.

Checks cover event title, description, tags, price/instructions and online URL text;
event cancellation reasons; comments and replies, including edits; reviews, edits and
organizer replies; application messages and participant removal reasons; profile name,
bio, languages and social-link text, including onboarding; and user-created place names
and addresses. Event publication and onboarding completion also check stored content,
including drafts created before moderation was enabled. A concurrent text change
during those checks returns 409 so the caller can reload and retry. No inference
request runs inside a database transaction or while holding content row locks.

The policy rejects clear profanity, targeted harassment, threats, hate against protected
groups (including religious groups), explicit sexual content/solicitation, child sexual
exploitation, serious harmful instructions, and dangerous activities promoted to minors.
Peaceful religious discussion, criticism without abuse, prevention/education, and ordinary
16+/18+ event labels remain allowed. Automatic rejection does not ban the account.
Existing manual reports and administrator moderation remain available. Private abuse
reports are deliberately not filtered, so users can report and quote abusive content.
Existing published records are not bulk rescanned. Uploaded image pixels, OCR and
external link destinations are not analyzed by this text-only model.

Explicit first-person threats are rejected by a narrow local guard before inference;
other content is reviewed by the model using the policy above. All changed textual
fields are grouped for checking. Long input is checked in at most
1000-character batches with a 200-character overlap; no tail is silently truncated.
A write supports at most 8000 normalized text characters (413 above this limit).
Completed verdicts are cached for 24 hours in PostgreSQL using a policy-versioned content
hash. Only the hash, field/rule pairs and expiry are stored, without source text or quotes.
Concurrent identical checks share inference within an API process. Each caller reserves
one of 20 uncached checks per account per ten minutes. Failed checks refund the same
window. A completed rejection uses one check. The two PostgreSQL slots are shared across
replicas. In enforce mode only moderation can acquire slot 1. Either service can use slot 2.
After three consecutive inference failures a process pauses for 30 seconds, then allows
a single probe. Busy and recovering responses include `Retry-After`. Logs record durations,
outcomes and slot pressure without source text. Model calls have a combined 60 second
deadline, reject redirects and accept at most 128 KiB of JSON. The API worker removes
expired entries. Increment `policy.revision` in `src/modules/moderation/text-policy.ts`
for changes to prompts, rules or normalization. Model and policy parameters enter the cache key.

When content is rejected, the write returns 422, for example:

```json
{
  "status": "error",
  "code": "CONTENT_REJECTED",
  "message": "Content violates the community rules. Edit the indicated fields and try again.",
  "details": [{ "field": "description", "rule": "THREATS" }]
}
```

The frontend should keep the user's input, highlight `details[].field` and let the user
edit and resubmit. For 503 retain the text and offer retry. The feature is a bounded
automated filter and can still make classification errors. Run opt-in live checks by
setting `CONTENT_MODERATION_LIVE_TEST_URL` and executing
`pnpm --filter api exec vitest run --project unit tests/unit/moderation/text-moderation.live.test.ts`.

Moderation live tests use the local, ignored file
`tests/unit/moderation/text-moderation.live.cases.json` when present, or the bundled synthetic
fixtures otherwise. Share private examples only with developers who need them.
For a new set, copy `text-moderation.live.cases.example.json` next to it without `.example` in
the name, then replace the rejection placeholders with your private examples. The example file
documents the structure; its placeholders are not a working rejection dataset. Each case uses
a neutral lowercase `name` in reports; source text and model verdicts are not logged. Invalid
JSON or structure fails the suite with a generic message that does not expose the input.

## Local event draft assistant

The quick start builds and starts Ollama. To start Ollama on its own, run
`docker compose -f infra/docker/compose.yml --profile assistant up -d --build --wait ollama`
from the repository root.
The build downloads the quantized Qwen3 weights into the `lokua-ollama:qwen3-1.7b` image.
The local environment template sets `ASSISTANT_OLLAMA_URL=http://127.0.0.1:11434`.
If you already have an `apps/api/.env`, add that setting there and restart the API.
Use `http://ollama:11434` for an API on the same Compose network.

### Connect the event form

Add a «Заповнити з опису» action to the event creation screen. Enable it for users eligible to create events (active user account, verified email, completed onboarding, age 16+). The browser calls the LOKUA API. Keep the Ollama URL in the backend configuration.

Send `POST /api/v1/assistant/event-draft` with a single `text` property (1–2000 characters after trimming). The route allows 10 requests per minute per account using the shared database rate-limit store and admits one generation across replicas in enforce mode or two when moderation is off. Apply migrations before enabling the assistant: `assistant_generation_slots` is required. Slots expire after 90 seconds if an API process crashes; model requests time out after 60 seconds. Ollama currently executes one generation at a time, so the second admitted request can wait inside Ollama. The model context is fixed at 4096 tokens and generated output at 512 tokens. Category context is capped at 30 entries. For browser sessions, reuse the existing API client with cookies enabled. In local development use `localhost` for both the frontend and the API, and set `CLIENT_URL` to the frontend's exact origin, including its port. For Postman, Bearer authentication is also supported.

The bundled model remains Qwen3 1.7B. Each draft uses one inference request with worked examples: the model first selects a category name and copies original-language evidence phrases, then writes Ukrainian title/description suggestions. The backend converts supported explicit phrases into form values and leaves unknown or contradictory facts null. Explicit format, registration, and capacity phrases can also be recognized directly when the model misses or translates its evidence. Date-like location hints are discarded. If generated prose adds a recognized price, age, format, registration, or capacity fact absent from the source, that prose falls back to the original input, truncated to the field limit; this fallback can retain the source language. Evidence fields remain internal, so the HTTP response shape is unchanged. The result is an editable draft, not a publication: organizers review and submit it through the normal event validation flow.

For checks against a running model, set `ASSISTANT_LIVE_TEST_URL` to its base URL and run `pnpm --filter api exec vitest run --project unit tests/unit/assistant/ollama-event-draft.live.test.ts`. These synthetic quality checks cover Ukrainian, Russian, and English inputs, including missing facts, price versus registration, age restrictions, category selection, and unsupported price/age claims in generated prose. They make actual inference requests; mocked unit/API tests and PostgreSQL integration tests verify the transport, access controls, and shared concurrency limit separately. Passing these examples does not guarantee correct extraction for every description.

Both live suites read `apps/api/.env`. The template includes `ASSISTANT_LIVE_TEST_URL` and
`CONTENT_MODERATION_LIVE_TEST_URL`, pointing to local Ollama. With those lines enabled, a normal
test run includes the live checks and requires Ollama with the configured model. Comment out
either line with `#` to skip that suite; uncomment it to enable it again. Restart a running test
watcher after changing `.env`. Variables already exported in your shell take precedence, so
remove those shell variables if commenting out a line does not disable the suite.

```js
async function suggestEventDraft(apiBaseUrl, description) {
  const response = await fetch(`${apiBaseUrl}/api/v1/assistant/event-draft`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: description.trim() })
  });

  if (!response.ok) {
    return { status: response.status, retryAfter: response.headers.get('Retry-After') };
  }

  const { data } = await response.json();
  return { status: response.status, ...data };
}
```

For example, given «Настільні ігри у Києві в суботу о 17:00, 5 місць, безкоштовно, за заявкою», a response may look like this.

```json
{
  "data": {
    "fields": {
      "title": "Настільні ігри у Києві",
      "description": "Зустріч для любителів настільних ігор.",
      "categoryId": null,
      "format": null,
      "capacityLimit": 5,
      "participationMode": "REQUEST",
      "ageRestriction": null,
      "isFree": true,
      "priceText": null,
      "itemsToBring": null
    },
    "hints": { "when": "в суботу о 17:00", "where": "у Києві" }
  }
}
```

1. While waiting, show a loading state and disable repeat submission. The API makes one model call with a 60-second timeout and returns JSON at the end.
2. Use non-null fields as editable suggestions. Preserve user edits, including edits made while the request was pending. Treat `false` as a valid suggestion. Validate the final form normally. The category ID comes from the active dictionary, and an age restriction the organizer cannot set is returned as `null`.
3. Display `hints.when` and `hints.where` next to the date and location controls. They contain phrases from the input. Let the organizer confirm dates in the form and select a location through the existing geolocation flow. A location UUID is required for offline events, and an HTTP(S) URL is required for online events. Supply both dates as ISO 8601 timestamps with offsets, or omit both while saving a draft. Clear `priceText` when `isFree` is true and require it when the event is paid.
4. Save the reviewed form with `POST /api/v1/events`. The request requires `title`, `description`, `categoryId`, `format`, `participationMode`, `ageRestriction`, and `isFree`, alongside the location or URL required by the selected format. Send these fields from the reviewed form. The API returns `201` with the saved draft. Publish only after the organizer chooses to do so, using `POST /api/v1/events/{id}/publish`.

| Status | Frontend behavior                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------------------------- |
| 400    | Ask the organizer to enter a description of 1–2000 characters.                                                         |
| 401    | Use the existing session refresh or sign-in flow.                                                                      |
| 403    | Explain that the account cannot use event creation or show the API access error.                                       |
| 404    | Treat the assistant as unavailable and keep the manual form usable.                                                    |
| 429    | The route allows 10 requests per minute per account. Use `Retry-After` when accessible, or show a retry-later message. |
| 502    | Keep the description and form entries. Let the organizer retry manually.                                               |
| 503    | Show that the assistant is temporarily unavailable and keep manual entry usable.                                       |

The current contract returns a single set of suggestions. Conversation history and a dedicated off-topic response are outside this endpoint's contract. See the [assistant API schema](docs/openapi/paths/assistant.yaml), [geolocation API](docs/openapi/paths/geolocation.yaml), and [event creation API](docs/openapi/paths/events.yaml).

Run the 40-case Ukrainian assistant benchmark with `ASSISTANT_LIVE_TEST_URL` set to an Ollama origin:

```bash
pnpm --filter api benchmark:assistant
```

Set `ASSISTANT_BENCHMARK_CONCURRENCY=2` to measure parallel model calls (supported range 1–4). Results include per-field correct, missing, unexpected and wrong counts, failed calls, and p50/p95 latency. This directly exercises Ollama and the extraction logic; the authenticated API enforces its existing shared PostgreSQL generation slots and per-account minute limit. Use workload measurements before setting a daily quota.

For read-only latency measurements against a running API, use `node apps/api/scripts/benchmark-public-reads.mjs` from the repository root. `BENCHMARK_API_ORIGIN`, `BENCHMARK_REQUESTS`, and `BENCHMARK_CONCURRENCY` select the origin, requests per endpoint and concurrent clients. It reports successful-response p50/p95, failures and throughput for the catalog, map and categories. The default is 100 requests per endpoint with 10 concurrent clients against localhost.

## Browser diagnostics

The API generates a UUID `X-Request-ID` for each HTTP request and includes it in structured request logs. The web client sends a bounded failure category, server request ID when available, and HTTP status to `POST /api/v1/diagnostics/browser`. Reports omit content, paths, query strings, stacks, account identifiers and credentials. The API rate limits reports and logs the strictly validated fields for correlation. Configure centralized log retention and access on the deployment platform.
