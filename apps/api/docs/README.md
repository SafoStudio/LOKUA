# LOKUA API architecture

LOKUA runs as a modular monolith. Express and the background workers share a Node.js process and a PostgreSQL data source. TypeORM, S3 and SMTP adapters connect the application to its dependencies.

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

See the [API README](../README.md) for startup and the [OpenAPI paths](openapi/paths) for endpoint contracts.
