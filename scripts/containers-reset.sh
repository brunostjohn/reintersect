#!/bin/sh

set -eu

pnpm clean
docker compose up -d redis postgres meilisearch toxiproxy toxiproxy-init jaeger
pnpm exec wait-on tcp:5432 tcp:6379 tcp:7700
pnpm run db:seed
pnpm --filter @reintersect/backend meili:setup
docker compose up -d zero-cache
pnpm exec wait-on http-get://localhost:4848/keepalive
