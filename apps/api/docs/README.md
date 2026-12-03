# LOKUA API architecture

LOKUA runs as a modular monolith. Express and the background workers share a Node.js process and a PostgreSQL data source. TypeORM, S3 and SMTP adapters connect the application to its dependencies.

## Email-first registration

Password and Passkey signup start with `POST /api/v1/auth/registration/email` and
`{ "email": "user@example.com" }`. The endpoint returns a generic `202`, creates no
user or permanent credential, and emails a link to `/register#email=...&verificationToken=...`
on `CLIENT_URL`. The browser must read and remove this fragment, then let the email
owner choose their own password or create their own Passkey. Do not automatically
finish registration using credentials submitted before email ownership was proven.

- Password: `POST /api/v1/auth/register` requires `email`, `password`,
  `termsAccepted: true`, and `verificationToken`; `name` remains optional.
- Passkey: `POST /api/v1/auth/passkey/signup/options` requires `email` and
  `verificationToken` (`name` optional). Then send the same `verificationToken`,
  the returned `challenge`, `response`, and `termsAccepted: true` to
  `POST /api/v1/auth/passkey/signup/verify`.

The 256-bit token is stored as a purpose-specific hash in `passkey_challenges` with
type `SIGNUP_EMAIL`. It expires after 15 minutes. Passkey ceremonies last at most
five minutes and never outlive the email proof. Their `signup_verification_id`
binds them to the exact proof, including when several emails were requested for
the same address. Final token consumption, challenge consumption and account plus
credential writes commit together or all roll back. Successful registration returns
`201` with `emailVerified: true` and auth cookies. Both methods share one proof;
only one completion can win.

Stop old application instances, run migration `1795784659664`, and then serve the new code.
Do not run old and new registration handlers together during rollout. The migration invalidates old
signup/enrollment challenges and legacy verification links, rotates session versions
and revokes refresh sessions for unverified users. Legacy verification endpoints
return `410`; legacy unverified identities cannot obtain new auth tokens. Their
email owner can restart Email-first registration: only an active, unverified `USER`
identity can be reclaimed. Its ID and profile data are retained, but all old Password,
Passkey and Google credentials, sessions and recovery tokens are removed atomically
before installing the owner's new credential. Verified, blocked, deleted and privileged
accounts are never replaced. Existing profile data should be reviewed by the owner.

Password Reset still revokes all Passkeys and sessions, and Passkey enrollment still
requires verified email, fresh account proof and a current session checked under a row lock.
Google signup continues to require a verified email assertion from Google and never
automatically links an existing identity by email.

## Layers and composition

| Layer               | Responsibility                                                                       |
| ------------------- | ------------------------------------------------------------------------------------ |
| `presentation/http` | Express routes, authentication, Zod request validation and response views.           |
| `application`       | Use cases, transaction boundaries and ports for storage or other services.           |
| `domain`            | Business models, invariants and policies.                                            |
| `infrastructure`    | TypeORM entities and persistence adapters, S3, SMTP and other provider integrations. |

A port is a contract required by a use case. An adapter implements it. Each module factory assembles its dependencies and exposes its public API through named exports in `index.ts`. [bootstrap/modules.ts](../src/bootstrap/modules.ts) wires modules together. [server.ts](../src/server.ts) starts HTTP and workers, and [app.ts](../src/app.ts) configures shared middleware and mounts routers.

```mermaid
flowchart TB
    Client["Browser / API client"]
    subgraph HTTP["Express · presentation"]
        Middleware["Cookies, CORS, CSRF, authentication"]
        Routes["Router, Zod validation, response view"]
    end
    subgraph Modules["Modular monolith"]
        UseCase["Application use case"]
        Rules["Domain models and policies"]
        Port["Application port"]
    end
    subgraph Infra["Infrastructure adapters"]
        ORM["TypeORM · UnitOfWork"]
        S3["S3 adapter"]
        Provider["Nominatim adapter"]
    end
    Client -->|REST /api/v1| Middleware --> Routes --> UseCase
    UseCase --> Rules
    UseCase --> Port
    Port --> ORM --> PG[("PostgreSQL / PostGIS")]
    Port --> S3 --> Bucket[("MinIO / R2")]
    Port --> Provider --> Geocoder["Configured geocoder"]
    Routes -->|JSON response| Client
```

## Event changes and email

Use one `UnitOfWork` and pass its `TransactionContext` across ports when a change and its notification must commit together. The delivery worker claims a due row in a short transaction and sends mail after commit. Failed deliveries get a retry time. A worker crash after SMTP acceptance can cause redelivery.

```mermaid
flowchart TB
    subgraph Request["HTTP request"]
        Action["Event participation change"]
        UoW["UnitOfWork"]
        Event["Persist participation"]
        Notice["Publish notification"]
        Action --> UoW
        UoW --> Event
        UoW --> Notice
    end
    Event --> PG[("PostgreSQL")]
    Notice --> PG
    subgraph Worker["Notification worker"]
        Claim["Claim due row and commit"]
        Send["Send eligible email"]
        Result["Clear due time or schedule retry"]
        Claim --> Send --> Result
    end
    PG --> Claim
    Send --> SMTP["Brevo / local Mailpit"]
    Result --> PG
```

## Database

The diagrams show core tables and selected foreign keys. A solid line means the foreign key is part of the child table's primary key. [TypeORM migrations](../src/db/migrations) define the complete schema, indexes and deletion rules. TypeORM schema synchronization is disabled.

```mermaid
erDiagram
    users ||..o{ events : organizes
    categories ||..o{ events : classifies
    events ||..o{ event_occurrences : schedules
    events ||..o{ event_participations : receives
    users ||..o{ event_participations : joins
    events ||..o{ discussion_comments : hosts
    users ||..o{ discussion_comments : authors
    discussion_comments o|..o{ discussion_comments : parent
    events ||..o{ event_reviews : receives
    users ||..o{ event_reviews : authors
    events ||--o{ event_tags : links
    tags ||--o{ event_tags : labels
    events ||..o| event_location_snapshot : captures
    locations o|..o{ events : primary_location
    locations o|..o{ event_occurrences : location
    locations ||..o{ event_location_snapshot : source_location
    cities ||..o{ event_location_snapshot : city
    districts o|..o{ event_location_snapshot : district
    countries ||..o{ event_location_snapshot : country
    countries ||..o{ cities : contains
    cities ||..o{ districts : contains
    cities ||..o{ locations : contains
    countries ||..o{ locations : country
    districts o|..o{ locations : locates
    users o|..o{ locations : creator
```

```mermaid
erDiagram
    users ||..o| onboarding_states : progresses
    cities o|..o{ onboarding_states : selected_city
    users ||..o{ user_photos : owns
    users ||--o{ user_interests : chooses
    interests ||--o{ user_interests : links
    users ||..o{ user_blocks : blocker
    users ||..o{ user_blocks : blocked
    users ||..o| password_credentials : authenticates
    users ||..o| google_credentials : links
    users ||..o{ passkey_credentials : registers
    users ||..o{ refresh_sessions : holds
    users ||..o{ email_verification_tokens : verifies
    users ||..o{ password_reset_tokens : resets
    users ||..o{ notifications : receives
    users ||..o{ reports : submits
    users o|..o{ reports : assigned_moderator
    users ||..o{ audit_logs : actor
```

- `events` keeps publication, schedule and visibility fields. Each user has at most one participation and one review per event. `event_location_snapshot` copies the address and coordinates and retains foreign keys to the source location and geographic catalog.
- `locations` stores exact and public coordinates as PostGIS geography. `geocoding_cache` and `geocoding_request_slot` support the provider integration.
- `users` holds account and profile state. `onboarding_states` tracks the setup draft. Other operational tables include `passkey_challenges`, `security_events`, `auth_rate_limits`, `discussion_comment_quotas` and `status_transitions`.
- `notifications`, `reports` and `audit_logs` identify targets with a type and ID. Those target IDs can refer to different tables.

## PostgreSQL-backed jobs and event search

Notifications are written to PostgreSQL in the same transaction as the domain change. Delivery workers
claim rows with `FOR UPDATE SKIP LOCKED`, set a five-minute lease, and send email after the transaction
commits. A worker crash can cause a retry after the lease expires, so email delivery is at least once and
SMTP may receive a duplicate if the process stops after provider acceptance. Failed sends use exponential
backoff, run for at most eight attempts, and then move out of the pending queue with `email_failed_at` and
a sanitized `email_last_error_code`. The worker claims up to five rows per batch and sends them concurrently.

The queue index contains only rows that can still be retried. The notification inbox has a separate
recipient-and-cursor index for its descending pagination. Event title, description and tag search use
`pg_trgm` GIN indexes with `ILIKE`; `%`, `_` and backslash in user input are escaped so they remain literal
search characters. These indexes should be evaluated with `EXPLAIN (ANALYZE, BUFFERS)` on representative
data before adding more indexes.

```sql
SELECT id, type, email_attempts, email_failed_at, email_last_error_code
FROM notifications
WHERE email_failed_at IS NOT NULL
ORDER BY email_failed_at DESC;
```

## Cursor pagination

Event feeds, personal events, participation lists, discussions, reviews, notifications and reports
use keyset pagination with a stable ID tie breaker. Queries fetch at most `limit + 1` rows to return
`limit` items and determine `pagination.hasMore` without counting the entire result set. The notification
inbox also counts unread items for its badge.

Pass `pagination.nextCursor` back as `cursor` with the same filters, sort order and view. Reset the
cursor when those change, and stop loading when `hasMore` is false. Feed pages default to 20 items
(maximum 50); map pages default to 100 (maximum 200). Feed and map cursors are limited to 512 characters.
Other list limits are documented in OpenAPI. Geographic searches return bounded matches, and dictionary
endpoints return their catalogs; these do not expose continuation cursors.

`IndexCursorPagination` adds indexes matching the common list filters and cursor ordering. Distance
sorting and organizer-wide review sorting can still require sorting matching rows; a page limit alone
does not bound database work. Check query plans on representative production data before promising
latency at scale. UUID-only cursors used by some lists require their anchor row to remain in the database.

## Geolocation behavior

Account-owned locations stay private, including after the creator reference is cleared. Public location
lookups and searches exclude those locations and references used by offline events. Exact location
lookups require an active authenticated account and return only catalog locations or the account's own
locations. Event address access is checked separately through event details.

Nearby searches use public geography points and distances in meters, with a 100–100,000 m radius.
Bounding box searches use an inclusive longitude/latitude rectangle, at most five degrees per axis,
and a GiST index on `public_coordinates::geometry`. Crossing the antimeridian requires separate requests.
Both searches have bounded result sets without continuation cursors.

Forward geocoding caches successful results for 30 days, separating provider, address, city and country.
Concurrent equivalent requests share one operation within each application process, including its cache
write; failures allow subsequent retries. Provider access across processes is limited through a shared
PostgreSQL slot to one request per second. Reverse geocoding uses the same slot but has no persistent
cache. Without `NOMINATIM_BASE_URL`, provider requests return 503. Provider tests use mocked HTTP responses.
City/country and district/city references are checked when creating locations; coordinates are range-checked
but are not checked against the selected city's geographic boundary.

See the [API README](../README.md) for startup and the [OpenAPI paths](openapi/paths) for endpoint contracts.
