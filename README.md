# LOKUA

Monorepo for LOKUA — a platform for organizing and attending events.

## Structure

```
LOKUA/
├── apps/
│ ├── api/ # backend
│ └── web/ # frontend
├── infra/
│   └── docker/ # Compose stack and Dockerfiles
└── package.json # pnpm workspace
```

## Applications

- [Backend (apps/api)](./apps/api) — REST API.
- [Frontend (apps/web)](./apps/web) — client application.

## Quick start

Install Node.js 24, pnpm 12, and Docker with Compose v2. On Windows or macOS, start Docker Desktop and wait for it to be ready. The first startup requires internet access and free disk space for the images. The Ollama image with its bundled model alone takes about 11 GB on the tested Windows setup.

```bash
pnpm dev:local
```

Run this command in the cloned repository root. It installs dependencies, creates `apps/api/.env` from the local template if needed, starts PostGIS, pgAdmin, MinIO, Mailpit and Ollama, initializes the storage buckets, and applies migrations to the development and test databases. It then starts the API on your machine in watch mode. Compose builds the Ollama image if it is missing and reuses it on later runs.

- [API health](http://localhost:3003/health)
- [API documentation and interactive requests](http://localhost:3003/docs)
- [Local email inbox](http://localhost:8025)

`apps/web` currently contains a placeholder. Use the API documentation to try the backend.

Use Ctrl+C to stop the API. To stop the Docker services and keep their data, run from the repository root:

```bash
docker compose -f infra/docker/compose.yml --profile assistant stop
```

See the [API README](apps/api/README.md#local-development) for local ports and configuration.
