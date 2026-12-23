# LOKUA 1.0

Monorepo for LOKUA 1.0 — a Ukrainian-language, mobile-first MVP for discovering, organizing and attending events.

## Structure

```
LOKUA/
├── apps/
│ ├── api/ # backend
│ └── web/ # frontend
├── infra/
│   ├── docker/ # Local and full application Compose stacks
│   └── managed/ # Managed-provider deployment settings
└── package.json # pnpm workspace
```

## Applications

- [Backend (apps/api)](./apps/api) — REST API.
- [Frontend (apps/web)](./apps/web/README.md) — web application, MVP feature catalog, screenshots, architecture and user flows.

## Quick start

Install Node.js 24, pnpm 12, and Docker with Compose v2. On Windows or macOS, start Docker Desktop and wait for it to be ready. The first startup requires internet access and free disk space for the images. The Ollama image with its bundled model alone takes about 11 GB on the tested Windows setup.

```bash
pnpm dev:local
```

Run this command in the cloned repository root. It installs dependencies, creates `apps/api/.env` from the local template if needed, starts PostGIS, pgAdmin, MinIO, Mailpit and Ollama, initializes the storage buckets, and applies migrations to the development and test databases. It then starts both the API and Web on your machine with hot reload. Compose builds the Ollama image if it is missing and reuses it on later runs.

- [API health](http://localhost:3003/health)
- [API documentation and interactive requests](http://localhost:3003/docs)
- [Local email inbox](http://localhost:8025)
- [Web application](http://localhost:5173)

Use `pnpm dev` to restart both applications after setup, or `pnpm api` and `pnpm web` for individual services. Use Ctrl+C to stop the development servers. To stop Docker services and keep their data, run:

```bash
pnpm local:stop
```

## Deployment options

The [infrastructure guide](infra/README.md) describes all three supported configurations, environment variables, startup commands, backups and deployment checks:

- Host-based local development with Docker infrastructure (`pnpm dev:local`).
- Managed API, Web, database and storage services.
- Full Docker application stack (`pnpm docker:up`), including a public HTTPS self-hosted configuration.
