# LOKUA

Monorepo for LOKUA — a platform for organizing and attending events.

## Structure

```
LOKUA/
├── apps/
│ ├── api/ # backend
│ └── web/ # frontend
├── docker-compose.yml
└── package.json # pnpm workspace
```

## Applications

- [Backend (apps/api)](./apps/api) — REST API.
- [Frontend (apps/web)](./apps/web) — client application.

## Quick start

Install Node.js, pnpm and Docker Compose, then run from the repository root.

```bash
pnpm dev:local
```

The backend starts on port 3003 by default. See the [API README](apps/api/README.md) for local services, configuration and diagnostics.
