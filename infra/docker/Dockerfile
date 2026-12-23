# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS dependencies
WORKDIR /workspace
ENV HUSKY=0
RUN npm install --global pnpm@12.16.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile

FROM dependencies AS api-build
COPY apps/api apps/api
RUN pnpm --filter api build
RUN pnpm --filter api deploy --prod /out/api

FROM node:24-bookworm-slim AS api-runtime
WORKDIR /app
ENV NODE_ENV=production LOG_PRETTY=false BIND_HOST=0.0.0.0 PORT=3003
COPY --from=api-build --chown=node:node /out/api/ ./
COPY --from=api-build --chown=node:node /workspace/apps/api/dist ./dist
USER node
EXPOSE 3003
CMD ["node", "dist/server.js"]

FROM dependencies AS web-build
ARG API_ORIGIN=http://api:3003
ARG PUBLIC_ASSETS_ORIGIN=http://minio:9000/lokua-assets
ARG SITE_URL=http://localhost:5173
ENV API_ORIGIN=$API_ORIGIN PUBLIC_ASSETS_ORIGIN=$PUBLIC_ASSETS_ORIGIN SITE_URL=$SITE_URL
ENV NEXT_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
COPY apps/web apps/web
RUN pnpm --filter web build

FROM node:24-bookworm-slim AS web-runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=5173 NEXT_TELEMETRY_DISABLED=1
COPY --from=web-build --chown=node:node /workspace/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /workspace/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=node:node /workspace/apps/web/public ./apps/web/public
USER node
EXPOSE 5173
CMD ["node", "apps/web/server.js"]
