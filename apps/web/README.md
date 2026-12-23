# LOKUA 1.0 — Web

LOKUA is a Ukrainian-language, mobile-first event platform for discovering local and online gatherings, meeting people with shared interests, and organizing your own events. Version **1.0** is the current MVP of the LOKUA monorepo.

The frontend integrates with the Express REST API, PostgreSQL/PostGIS and S3-compatible media storage through the documented API contract.

## Screenshots

Actual browser captures from the local application on 22 December 2026. The interface has four seasonal palettes, illustrations and matching controls.

### Spring — event discovery

![Spring theme, desktop event feed and featured event carousel](docs/screenshots/spring-feed.jpg)

### Summer — event details

![Summer theme, desktop event page with organizer, event facts and participation action](docs/screenshots/summer-event.jpg)

### Autumn — sign-in

![Autumn theme, sign-in with passkey, password and Google](docs/screenshots/autumn-login.jpg)

### Winter — mobile experience

<p>
  <img src="docs/screenshots/winter-feed-mobile.jpg" alt="Winter theme, mobile event feed" width="320" />
  <img src="docs/screenshots/winter-register-mobile.jpg" alt="Winter theme, mobile registration form" width="320" />
</p>

## MVP features

| Module                    | Available functionality                                                                                                                                                                                                                                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication            | Email-first signup with password or passkey, Google sign-in, resend verification link, password reset, change email/password, add passkey, logout, consent and legal pages.                                                                                                                                      |
| Onboarding                | Date of birth and age gates, name and main photo, city, minimum three interests, optional bio, languages and social links; return to the intended event or personalized feed.                                                                                                                                    |
| Profiles                  | Profile editing, 1–3 photos and main photo selection, immutable birth date for regular users, organizer rating, pinned reviews, event history, email preferences, deletion and recovery.                                                                                                                         |
| Event management          | Multi-step editor, category and tags, cover and additional photos, dates, venue lookup, online meeting link, limits, participation mode, age restriction, cost, items to bring, preview, draft, publish, edit, cancel, delete and duplicate. AI-assisted draft suggestions when the API assistant is configured. |
| Discovery                 | Featured carousel, city-scoped feed, interest recommendations, category/date/format/price/availability filters, search, distance sorting with location consent, list/map view, cursor pagination, online fallback and empty states.                                                                              |
| Event page                | Shareable canonical URL, media, description, organizer rating and review preview, event status, capacity, participation action, cancellation reason, safety rules and private meeting details for eligible viewers.                                                                                              |
| Participation             | Free join, request with optional message, applicant profile and approval/rejection, withdrawal, removal with optional reason, time overlap warning and participant roster.                                                                                                                                       |
| My events                 | Going, applications, organizing, drafts and past events with their corresponding statuses and organizer controls.                                                                                                                                                                                                |
| Discussion                | Comments and one-level replies, organizer label, edit/delete own comment, organizer moderation and administrator-only archived discussion.                                                                                                                                                                       |
| Reviews                   | 1–5 stars and optional text after the event, editing within the allowed window, organizer reply, pinning and reviews on organizer/event pages.                                                                                                                                                                   |
| Notifications             | Inbox, unread count, read status and links to events/application queues; API email delivery and scheduled reminders.                                                                                                                                                                                             |
| Safety and administration | Content/profile reports, user blocking and unblocking, moderation queue, hide/restore content, temporary/permanent account restrictions, birth-date correction, category/interest management and statistics.                                                                                                     |

The API enforces access, age, capacity, visibility and account status. Exact meeting addresses and online links are reserved for the organizer and eligible approved participants, with administrative access supported by the API. Participation and discussion writes require completed, verified profiles. See [user flows](docs/USER-FLOWS.md) for navigation and access conditions.

## Technology stack

| Layer               | Technology                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------- |
| Web framework       | Next.js 16, App Router, Server and Client Components                                         |
| UI                  | React 19, TypeScript 5.9, Tailwind CSS 4, shared CSS design tokens                           |
| HTTP and validation | Fetch API, Zod 4 runtime schemas, shared endpoint registry                                   |
| Authentication      | HttpOnly session cookies, API-managed authentication, SimpleWebAuthn browser client          |
| Maps                | Leaflet, API-backed geocoding, city-scoped event and venue markers                           |
| Typography          | Locally bundled Alegreya and Alegreya Sans fonts; bundled licenses                           |
| Verification        | ESLint, TypeScript, Node test runner via `tsx`, production SSR integration suite, Lighthouse |

## Getting started

Requirements: Node.js 24, pnpm 12.16.1 and Docker with Compose v2 for the local API infrastructure. Run commands from the repository root.

1. Start the backend infrastructure and API:

   ```bash
   pnpm dev:local
   ```

2. In a separate terminal, start the frontend:

   ```bash
   pnpm web
   ```

3. Open [http://localhost:5173](http://localhost:5173). The API defaults to [http://localhost:3003](http://localhost:3003), with [interactive API documentation](http://localhost:3003/docs). Local email is available in [Mailpit](http://localhost:8025).

When infrastructure is already running, `pnpm api` starts the API only. See the [backend setup guide](../api/README.md#local-development) for container setup and recovery. For fresh local sample events when needed, use `pnpm --filter api demo:refresh` in the local demo database.

## Configuration

Override these environment variables in the frontend environment as needed. Configure deployment values before building and starting the application.

| Variable                       | Default / purpose                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_ORIGIN`                   | `http://localhost:3003` — backend origin for server reads and same-origin rewrites.                                                             |
| `PUBLIC_ASSETS_ORIGIN`         | `http://localhost:9000/lokua-assets` — public bucket base URL for bundled demo covers.                                                          |
| `SITE_URL`                     | `http://localhost:5173` by default; set the final public HTTPS origin for canonical URLs, social previews, structured data, robots and sitemap. |
| `GOOGLE_SITE_VERIFICATION`     | Optional Google Search Console verification token.                                                                                              |
| `BING_SITE_VERIFICATION`       | Optional Bing Webmaster Tools verification token.                                                                                               |
| `NEXT_PUBLIC_WEB_VITALS_DEBUG` | `1` enables Core Web Vitals console diagnostics.                                                                                                |

For local login, keep both services on `localhost`. The backend's `CLIENT_URL` and `WEBAUTHN_ORIGIN` should be `http://localhost:5173`. Configure the Google success redirect to the frontend `/auth/callback`. Local `.env` files are Git-ignored.

## Source layout

```text
apps/web/
├── public/                 # Brand, icons, social preview, seasonal SVGs
├── src/
│   ├── app/                # Routes, layouts, metadata, sitemap, robots, styles
│   ├── modules/
│   │   ├── account/        # Session, authentication, profiles, account controls
│   │   └── events/         # Feed/detail contracts, catalog, maps, event actions
│   └── shared/
│       ├── api/            # HTTP transport, public server reads, endpoint registry
│       ├── seo/            # Site metadata and structured data
│       ├── styles/         # Seasonal tokens, patterns, fonts
│       └── ui/             # Controls, loading, notifications, carousel
├── tests/                  # Contract, transport, season and SSR tests
├── docs/                   # Architecture, user flows and screenshots
└── next.config.ts          # Backend and public asset rewrites
```

`@/*` resolves to `src/*`.

- [Frontend architecture and data flow](docs/ARCHITECTURE.md)
- [Routes, user flows and access matrix](docs/USER-FLOWS.md)
- [Backend architecture](../api/docs/README.md)
- [OpenAPI contract](../api/docs/openapi/openapi.yaml)

## Rendering, cache and privacy

The public feed and event details render on the server. Anonymous server requests omit credentials and validate responses with Zod. The feed uses a 60-second data cache; public dictionaries and sitemap catalog pages use 300 seconds. Event details are fetched without persistent caching and deduplicated within a single render request, including metadata generation. The season cookie makes the HTML request-specific.

After hydration, the session provider reads the authenticated account. Member calls use same-origin rewrites, HttpOnly cookies and `no-store`, with a shared refresh request for concurrent expired sessions. Protected pages render their shell and load account-specific information in the browser. See the [architecture guide](docs/ARCHITECTURE.md) for details.

## Seasonal design system

| Theme  | Palette and illustrations                                       |
| ------ | --------------------------------------------------------------- |
| Spring | Soft green and pink, flowering branches and botanical details   |
| Summer | Warm cream and golden accents, sun and water motifs             |
| Autumn | Terracotta and burgundy accents, leaves, pumpkins and mushrooms |
| Winter | Frosted blue, snowflakes, snowman and cocoa                     |

The theme follows northern calendar months automatically and is synchronized at local midnight. The user can manually choose a theme in account settings (`/account/profile`); the preference is saved in the `lokua-season` cookie and applied to the initial server render. Tokens live in `src/shared/styles/tokens.css`, and illustrations in `public/seasons/`.

## Quality and development commands

Run from the monorepo root:

| Command                           | Purpose                                                    |
| --------------------------------- | ---------------------------------------------------------- |
| `pnpm web`                        | Next.js development server on port 5173                    |
| `pnpm --filter web lint`          | ESLint with zero warnings                                  |
| `pnpm --filter web typecheck`     | Generate route types and check TypeScript                  |
| `pnpm --filter web test`          | Unit and contract tests                                    |
| `pnpm --filter web test:ssr`      | Build and test production SSR against an isolated mock API |
| `pnpm --filter web check:quality` | Lint, typecheck, unit and SSR tests                        |
| `pnpm --filter web build`         | Production build                                           |
| `pnpm --filter web start`         | Start the production build on port 5173                    |

The SSR integration suite verifies rendered HTML, anonymous cache reuse, fresh event details, canonical redirects, sitemap pagination, private-route metadata and isolation of member-only data. The unit suite covers API schema validation, HTTP transport, session refresh, map filters and seasonal behavior. Backend business-rule tests are in `apps/api/tests`.

With the local API and Web running, set `BROWSER_SMOKE_EXECUTABLE` to a Chrome or Edge executable and run `node tests/browser-smoke.mjs` from `apps/web`. The script exercises the home, login and registration routes at 360, 768 and 1440 pixels in all four seasonal themes, checks headings, keyboard skip focus, labels and horizontal overflow, and reports observed LCP. The default origin is `http://localhost:5173`; override it with `BROWSER_SMOKE_URL`.

## SEO, accessibility and performance

Public event URLs use canonical slugs and metadata with Open Graph, Twitter cards, structured data and breadcrumbs. Public HTTPS deployments expose a sitemap and robots directives. Local development and protected routes use `noindex`. The application manifest supplies icons and the application name.

The UI uses semantic landmarks, keyboard-accessible controls, visible focus, form labels, alternative image text, loading/error feedback and responsive layouts. Local fonts and the shared data cache support performance. Keyboard, mobile browser, screen-reader and seasonal contrast checks are part of manual acceptance.

Run Lighthouse against a running production build or deployed URL:

```bash
pnpm --filter web audit:quality http://localhost:5173/
```

The audit saves HTML and JSON reports in `.next/`. Local indexing restrictions affect the SEO score. The MVP targets mobile Lighthouse Performance ≥85 and LCP ≤2.5 seconds, measured on a representative environment. These metrics remain acceptance targets.

## API integration notes

- Member requests go through `/api/v1/`, and `/api/events/map` is also rewritten to the API. The backend enforces mutations and permissions.
- Email signup starts with `POST /api/v1/auth/registration/email`. Its link targets `/register` with a verification token in the URL fragment. Legacy verification endpoints return HTTP 410.
- The `/covers/` rewrite serves bundled demo covers from public storage. Uploaded images use API-signed media URLs. Profile and event upload controls accept JPEG, PNG or WebP up to 5 MB; the backend processes the images.
- The map preserves applicable feed filters and uses independent pagination per viewport. The editor uses city-scoped venue suggestions, forward/reverse geocoding and authenticated venue detail lookup.
- The [AI event draft guide](../api/README.md#connect-the-event-form) explains assistant response mapping, user review and the normal draft save flow.

## Project maintenance

The monorepo uses Conventional Commits and Husky checks. Generated build output, dependencies, local credentials, IDE settings, browser profiles, logs and personal notes are ignored. Documentation screenshots are intentional repository assets; use sample/public data and exclude credentials and private member information.
