# LOKUA Web

Next.js App Router, React, TypeScript and Tailwind CSS.

## Development

From the repository root, using Node.js 24 and pnpm 12:

```bash
pnpm install
pnpm web
```

Open http://localhost:5173.

```bash
pnpm --filter web lint
pnpm --filter web typecheck
pnpm --filter web build
pnpm --filter web start
```

## Source structure

Routes and metadata live in `src/app`. Domain features live in `src/modules/<domain>` and own their response schemas and UI. The events module renders the anonymous feed on the server. Set `API_ORIGIN` on the Next.js server to override the local backend. Only the anonymous GET helper opts into a 60-second cache.

`src/shared/api/backend/endpoints.ts` groups path templates by the files in the backend OpenAPI directory. Third-party providers use a separate transport in `src/shared/api/external`. Shared UI lives in `src/shared/ui`. Tailwind utilities and seasonal color tokens live in `src/shared/styles`. Seasons follow northern calendar months, using server time for initial HTML and local browser time after hydration. Run `pnpm --filter web test` for calendar and timer tests.

- `src/app/` — App Router routes, layouts and global styles.
- `src/modules/events/api/` — event queries, response schemas and pagination action.
- `src/modules/events/ui/` — event cards, covers, lists and catalog components.
- `public/icon.svg` — shared header logo and browser icon.
- `@/*` resolves to `src/*`.

Client development branches use the `web-` prefix (for example, `web-auth`).

## SEO and web quality

Set `SITE_URL` to the final public HTTPS origin before building and starting the production frontend (for example, `https://example.com`). This origin is used for canonical URLs, Open Graph, Twitter cards, sitemap entries and structured data. Development and deployments without a configured public HTTPS origin use `noindex` and a closed `robots.txt`.

- `/robots.txt` advertises `/sitemap.xml` on the public deployment.
- `/sitemap.xml` includes the home and legal pages and upcoming guest-visible events, paginated through the public catalog API. Account, authorization, organizer profiles, event drafts and moderation pages use `noindex` by default.
- Set `GOOGLE_SITE_VERIFICATION` or `BING_SITE_VERIFICATION` to the respective HTML verification token when registering the deployed site in Search Console or Bing Webmaster Tools. Submit the sitemap for the verified origin.
- Event pages use canonical slugs, social previews and breadcrumb structured data. Event rich-result markup requires a public physical address and keeps exact member-only venues and meeting links out of the structured data.
- `/manifest.webmanifest` provides the application name, colors and icons for supported browsers.

Run an on-demand Lighthouse audit against a running production build or deployed URL:

```bash
pnpm --filter web audit:quality http://localhost:5173/
```

The command uses headless Chrome and saves HTML and JSON reports under `apps/web/.next/`. Lighthouse checks SEO, accessibility, performance and best practices. A local environment's intentional indexing restrictions will be flagged by the SEO category.

For local performance diagnosis, set `NEXT_PUBLIC_WEB_VITALS_DEBUG=1` before starting or building the frontend. Core Web Vitals are then logged in the browser console. The optional diagnostic does not transmit metrics.

Keyboard review can include the skip link, visible focus, carousel pause and selection, disclosure panels, form labels and the map's marker details. Review these interactions at mobile widths, with reduced motion and with high-contrast settings.

## API integration

Default event covers are served from MinIO through the same-origin `/covers/` route. Local setup uploads the bundled seed images from `infra/docker/event-covers` to `lokua-assets/covers`. To use another environment, set `PUBLIC_ASSETS_ORIGIN` to the public bucket base URL before building the web app.

The local API runs at http://localhost:3003. Keep both services on `localhost` and configure the API `CLIENT_URL` and `WEBAUTHN_ORIGIN` as `http://localhost:5173`.

Member requests use the same-origin `/api/v1/` rewrite to `API_ORIGIN` with HttpOnly session cookies. Configure the Google success redirect to the frontend's `/auth/callback`. The signup email opens `/register` and carries its verification token in the fragment. Registration from an event or the event editor preserves the destination through onboarding.

The member dashboard is at `/account`, profile settings at `/account/profile`, and the event editor at `/events/new`. The moderation panel at `/admin` requires the API's ADMIN role. Passkey enrollment for existing accounts is available in profile settings.

Event discussions appear below the participation details. Completed events show participant reviews and link to the organizer's ratings, pinned reviews and event history at `/organizers/[id]`. The notification inbox at `/account/notifications` shows unread messages and links to the relevant event or application queue. Administrators can inspect reported content, open the author's account controls and read archived discussions from the moderation panel.

Use the [API architecture](../api/docs/README.md) and [OpenAPI contract](../api/docs/openapi/openapi.yaml) when implementing features.

The event editor uses city-scoped venue suggestions, nearby and bounding-box searches, and forward and reverse geocoding. Selecting a catalog venue loads its exact address through the authenticated location endpoint. The map reuses the list's event filters and fetches its own cursor for each viewport.

The application queue displays the applicant's questionnaire. Approved participants can open the event roster and the organizer's questionnaire. The admin statistics screen can check API liveness and database readiness on demand through the same-origin health routes.

Email verification starts with `POST /api/v1/auth/registration/email`. The legacy verification and resend routes return HTTP 410. Google completes its callback on the API, and image elements load signed media URLs returned by the API.

See the [event draft assistant integration guide](../api/README.md#connect-the-event-form) for the request, response mapping, and save flow.
