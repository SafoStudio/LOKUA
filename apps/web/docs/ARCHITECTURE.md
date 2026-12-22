# LOKUA 1.0 — Frontend architecture and data flow

[Overview](../README.md) · [User flows](USER-FLOWS.md) · [Backend architecture](../../api/docs/README.md) · [OpenAPI contract](../../api/docs/openapi/openapi.yaml)

## 1. System context

LOKUA Web is a Next.js App Router frontend in a pnpm monorepo. It renders the public discovery experience and manages interactive account and event workflows. The Express API owns authentication, business rules, authorization, persistence, moderation and integration with external services.

```mermaid
flowchart LR
    browser[Browser]
    subgraph web[Next.js Web]
        routes[App Router / Server Components]
        client[Client Components and React providers]
        public[Anonymous server transport]
        rewrite[Same-origin API rewrites]
        assets[Public cover rewrite]
    end
    api[Express REST API]
    db[(PostgreSQL / PostGIS)]
    media[S3-compatible media]
    oauth[Google / WebAuthn]
    mail[Email provider]
    geo[Geocoding and map services]
    ai[Ollama assistant and moderation]

    browser -->|HTML / RSC / JS| routes
    browser --> client
    routes --> public -->|Anonymous HTTP| api
    client -->|Cookie-authenticated HTTP| rewrite --> api
    browser --> assets --> media
    api --> db
    api --> media
    api --> oauth
    api --> mail
    api --> geo
    api --> ai
    client -. Map tiles .-> geo
    browser -. Signed media URLs .-> media
```

The local web origin is `http://localhost:5173` and the API origin is `http://localhost:3003`. `next.config.ts` rewrites `/api/v1/*`, `/api/events/map`, health/readiness and public `/covers/*` requests. The real API contract is in `apps/api/docs/openapi/`; `shared/api/backend/endpoints.ts` groups the corresponding URL templates.

## 2. Source boundaries

| Directory                | Responsibility                                                                                                                                            |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app`                | Route-level composition, layouts, metadata, global styles, document structure, legal screens, sitemap and robots                                          |
| `src/modules/account`    | Authentication, session provider and gate, passkey enrollment, profile form fields, account preferences, reporting, blocking, moderation account controls |
| `src/modules/events/api` | Public feed and detail reads, Zod contracts, event references, map filters and request parameters, Kyiv time conversion, review contracts                 |
| `src/modules/events/ui`  | Carousel cards and catalog, filters, map and venue picker, event story, participation, manager actions, comment and review UI, editor assistant           |
| `src/shared/api`         | JSON parsing, server-only public reads, browser transport, request lifecycle, API errors and image uploads                                                |
| `src/shared/ui`          | Shared buttons, inputs, select, disclosure, paging, carousel, loading indicators, notifications, season controls, brand and ornament                      |
| `src/shared/styles`      | Font files/licenses, semantic CSS color tokens, button theme styling, patterns, seasonal calendar logic                                                   |
| `src/shared/seo`         | Site metadata, public/private indexing policy, canonical URL helper and JSON-LD                                                                           |

Routes compose domain components and shared infrastructure. Domain UI code calls its API contract or `shared/api` for HTTP. Common controls and transport are shared between the account and events modules. `@/*` is the TypeScript import alias for `src/*`.

## 3. Rendering and caching

| Data or screen                                        | Rendering                                                 | Cache / consistency                                                                                                                              |
| ----------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Public home and featured events                       | Server Components and hydrated catalog                    | Anonymous feed requests use Next.js revalidation at 60 seconds.                                                                                  |
| Public event detail and metadata                      | Server rendering with hydrated participation and feedback | No persistent data cache; matching metadata/page reads are deduplicated within one request. A legacy UUID redirects to the canonical event slug. |
| Categories, cities, sitemap catalog pages             | Public server reads                                       | 300-second data revalidation.                                                                                                                    |
| Auth screens                                          | Server-rendered initial forms with client interactions    | Read verification fragments and remembered navigation after hydration.                                                                           |
| Account, onboarding, editor, organizer profile, admin | Server layout and client data loading                     | Browser requests use `no-store` and the session provider. Protected route metadata uses `noindex`.                                               |
| Season selection                                      | Server root layout and client season provider             | The `lokua-season` cookie selects request-specific HTML; client synchronizes the calendar at midnight and on wake.                               |

`publicGet()` is server-only. It restricts requests to `API_ORIGIN`, omits credentials, rejects redirects, and validates payloads with Zod. Public event schemas discard authenticated fields and mask exact addresses. `auth/me`, member events, profile and admin data use browser requests exclusively through the member transport.

### Public feed and authenticated hydration

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js server
    participant C as Anonymous data cache
    participant A as API

    B->>N: GET / with seasonal preference
    N->>C: Public featured feed, catalog and cities
    alt Cache miss or revalidation
        C->>A: Anonymous GET events and dictionaries
        A-->>C: Public results
    end
    C-->>N: Schema-validated data
    N-->>B: HTML and React payload with public events
    B->>A: GET auth/me via same-origin rewrite
    alt Active session
        A-->>B: Account and capabilities
        B->>A: Member feed and interest recommendations
        A-->>B: Age-, city- and access-filtered results
    else Guest
        A-->>B: Unauthorized
        Note over B: Public feed remains visible
    end
```

### Event detail

The route `/events/[slug]` resolves public data for SEO and initial HTML. Metadata and page rendering request the same public event. After the session is resolved, `Participation` requests the member detail, if authenticated. The UI uses the returned `actions` capabilities for join, apply, cancel and review. Public event HTML and anonymous response contracts exclude precise addresses, private meeting URLs and participant-specific actions. The backend handles age restrictions, hidden events and missing events; the web page uses non-indexable metadata for unavailable events.

## 4. State and request lifecycle

| State                                                               | Owner                                                                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Current account, loading and authentication errors                  | `Session` React provider (`modules/account/session.tsx`)                                                |
| Profile, filtered list, event detail, review pages, dictionaries    | `useResource()` hook per component; optional previous-data retention and bounded local response map     |
| Form progress, draft inputs, filters, map visibility, selected tabs | Local React component state, form elements and URL parameters where applicable                          |
| Mutations and pending action status                                 | `useAction()` hook; a successful mutation reloads the relevant resource or navigates to its saved route |
| Notifications and loading feedback                                  | Shared providers                                                                                        |
| Theme                                                               | `SeasonProvider`, cookie and local calendar                                                             |
| Login return destination                                            | Validated `next` parameter and short-lived pending-action entry in local storage                        |

`shared/api/request.ts` sends browser requests with `credentials: 'same-origin'` and `cache: 'no-store'`. A 401 triggers one shared refresh request for concurrent calls; the original method and body can then be retried once. A failed refresh dispatches a session-expired event and `Session` clears the member state. The API sets and manages authentication cookies.

```mermaid
sequenceDiagram
    participant U as Member
    participant UI as Client component
    participant T as Shared request transport
    participant A as API
    U->>UI: Confirm event participation
    UI->>T: POST event participation
    T->>A: Same-origin request with session cookies
    opt Access token expired
        A-->>T: 401
        T->>A: POST auth/refresh (shared single request)
        A-->>T: Refreshed cookies
        T->>A: Retry original POST once
    end
    A-->>T: Result or validation/conflict error
    T-->>UI: Data or ApiError
    alt Success
        UI->>A: Reload member event details
        A-->>UI: Updated status, count and allowed actions
    else Error
        UI-->>U: Localized actionable feedback
    end
```

`useResource()` cancels obsolete requests and ignores stale responses, times out after 20 seconds and exposes reload/error/loading state. Zod validates the session, public/member feed and event detail, review and city contracts. Other resources use typed response envelopes and API validation. Backend schemas and permission checks remain authoritative for all inputs.

## 5. Authentication and access

Authentication is API-managed. Email signup starts by requesting a proof link; the email fragment supplies a token when the user chooses a password or passkey. Google authentication redirects through the API and returns to `/auth/callback`. A current account can enroll passkeys in settings using SimpleWebAuthn. The `Gate` component redirects unauthenticated or incomplete-profile users to their required screen.

`safeReturn()` validates allowed local destinations, including canonical event references and supported account/editor routes. An incomplete signup defaults to the feed after onboarding; event and editor destinations are preserved. API permissions govern every sensitive action regardless of route or client state. Member age, active status, completed onboarding, verified email and ownership determine available features. The user controls and moderation screens use capabilities and API responses to present applicable actions.

## 6. Event discovery, editor and data flows

### Catalog and map

The catalog starts with a public or member feed response. `FeedFilters` builds query parameters; `EventCatalog` persists the active selection locally, loads a filtered feed and appends cursor pages with duplicate-ID protection. Leaflet is dynamically imported for map view. Map filters preserve category, date, search, format and applicable participation selection, while bounding box and map cursor are independent. Distance sorting requests the browser's geolocation with consent. Public markers use the location precision returned by the API.

### Create and edit

```mermaid
flowchart TD
    form[Editor: main details]
    ai[Optional description assistant]
    dates[Dates, format and venue]
    audience[Capacity, participation and age]
    review[Preview]
    files[Upload selected media via API]
    persist[POST draft or PATCH existing event]
    publish[POST publish]
    mine[My events / drafts]
    detail[Canonical event detail]
    form --> dates --> audience --> review
    ai -->|Suggested fields; user checks| form
    review --> files --> persist
    persist -->|Save draft| mine
    persist -->|Publish new draft| publish --> detail
    persist -->|Edit published event| detail
```

The editor converts local date-time fields to ISO instants for `Europe/Kyiv`, checks ordering and selected media limits, and submits API fields. Offline events use selected catalog location details or create a confirmed venue from geocoding. Uploads go to the scoped API endpoint and return media URLs; the API validates type/size, processes media and applies ownership rules. The editor handles cover and retained gallery selection and submits a new media list on save. Assistant suggestions are editable form values. Publication occurs through the explicit event API after saving the draft.

The event lifecycle, seat concurrency, approval, time overlap, cancellation, notifications, comment archive and review window are implemented in the API. UI actions use the corresponding endpoints and refresh the relevant resource after successful changes.

## 7. Presentation and SEO

- Root layout sets `lang="uk"`, theme and fonts, skip link and context providers.
- `tokens.css` maps spring/summer/autumn/winter semantic colors to Tailwind utilities. `patterns.css` and seasonal SVGs provide thematic decorations; common buttons inherit the palette and motif.
- Fonts are locally bundled using Next.js font loading. Images use Next.js image components with appropriate sizing or direct signed-media loading.
- Shared controls, lists, disclosures and carousels provide keyboard navigation, visible focus, semantic markup, reduced-motion support and status/error feedback.
- `shared/seo/site.ts` centralizes origin and indexing policy. Public pages define canonical metadata, preview images and JSON-LD. Protected routes use `noindex`. Sitemap enumerates public event pages with cursors. The manifest exposes icons and application information.

## 8. Validation and maintenance

| Test                             | Main responsibility                                                                                      |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `tests/api-integration.test.mjs` | Endpoint registry, safe navigation references, refresh behavior, map query and mutation transport        |
| `tests/data-contracts.test.mjs`  | Public/member schemas, private field isolation, optional profile serialization and session contracts     |
| `tests/season.test.mjs`          | Calendar boundaries, cookie preference and midnight synchronization                                      |
| `tests/ssr.integration.mjs`      | Production HTTP HTML, caching, canonical redirects, metadata, sitemap and guest privacy using a test API |
| `apps/api/tests`                 | Domain rules, HTTP endpoints, database integration, concurrency and worker lifecycle                     |

Run `pnpm --filter web check:quality` for lint, types, unit/contract tests and production SSR tests. Browser acceptance uses the [user flows](USER-FLOWS.md). Lighthouse, device compatibility, accessibility and stage metrics require checks in their representative environments.
