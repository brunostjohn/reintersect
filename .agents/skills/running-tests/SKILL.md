---
name: running-tests
description: Use when running or debugging Reintersect unit tests or Playwright e2e tests locally — especially zero-cache webServer timeouts, SchemaVersionNotSupported or empty-replica errors, NODE_MODULE_VERSION mismatches, hung initial sync, "port 3007 already used", sync-error banners, or e2e behavior that doesn't match the code you just wrote.
---

# Running Tests

## Overview

Unit tests are cheap and isolated; e2e boots five servers and is stateful. **Assume any zero-cache failure is unclean setup or environment, not code, until proven otherwise.**

## Unit tests

```sh
# Single file — no secrets needed if it only uses test layers from @reintersect/effect/test
pnpm --filter @reintersect/backend exec vitest run src/utils/downloadLinks.test.ts

# Full backend suite (needs secrets)
cd apps/backend && pnpm exec infisical run --env=dev -- vitest
```

`infisical` is a workspace dep in `node_modules/.bin`, not a global — always invoke it as `pnpm exec infisical run --env=dev -- <cmd>`.

## E2E prerequisites

Run all commands from the **repo root** unless a `cd` says otherwise. Prereqs 1 and 3 apply to every run; prereq 2 only when workspace package sources changed since their last build.

1. **Node ≥ 22 on PATH** — a non-interactive shell may resolve nvm's Node 20, which makes zero-cache's initial sync hang forever (its own logs warn "If initial sync hangs, run zero-cache with Node v22+"). Any Node ≥ 22 works; Homebrew's install here is:

   ```sh
   export PATH="/opt/homebrew/opt/node@26/bin:$PATH"
   ```

   If zero-cache then exits with a `NODE_MODULE_VERSION` mismatch, refresh the native binary:

   ```sh
   cd node_modules/.pnpm/@rocicorp+zero-sqlite3@*/node_modules/@rocicorp/zero-sqlite3 && npx prebuild-install
   ```

2. **Rebuild the workspace dists the dashboard bundles** — it consumes `dist/`, not source, so stale builds silently run old code:

   ```sh
   pnpm turbo build --filter=@reintersect/backend --filter=@reintersect/tiptap
   ```

3. **Reset e2e state** (mandatory after any aborted or failed run):

   ```sh
   docker compose -p reintersect-e2e-test -f compose.test.yml down -v
   rm -f /tmp/e2e-test-sync-replica.db /tmp/e2e-test-sync-replica.db-wal /tmp/e2e-test-sync-replica.db-shm
   lsof -ti tcp:3007 -ti tcp:3008 -ti tcp:4747 | xargs kill 2>/dev/null
   ```

   `down -v` matters: Playwright teardown only *stops* containers. A surviving postgres volume keeps zero's publications, which the next `prisma db push --force-reset` empties, producing `SchemaVersionNotSupported`.

## Running e2e

The in-run DB reset trips Prisma's AI-agent guard: ask the user for consent first, then prefix the command with `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="<their exact consent message>"`. Runs take 2–3 minutes — run in the background, redirect output to a log, and append an exit sentinel:

```sh
cd apps/dashboard && PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION="<consent>" \
  pnpm exec infisical run --env=dev -- pnpm exec playwright test \
  e2e/authenticated/uploads/downloadLinks.spec.ts --project="authenticated chromium" \
  > /tmp/e2e.log 2>&1; echo "E2E:$?" >> /tmp/e2e.log
```

## Failure symptoms

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Timed out waiting ... from config.webServer` (zero cache) | Node < 22 hang, or stale volume/replica | Prereqs 1 + 3 |
| `SchemaVersionNotSupported`, table "is not one of the replicated tables: ." | Postgres volume survived a previous run | `down -v` + rm replica |
| `NODE_MODULE_VERSION 115 ... requires 147` | zero-sqlite3 compiled for another Node | `npx prebuild-install` in its dir |
| `http://localhost:3007/healthz is already used` | Stray backend from an earlier run | `lsof -ti tcp:3007 \| xargs kill` |
| Every authenticated test fails in `waitForCircleSidebar`; app shows a "Sync error" banner | Zero client can't sync (causes above) | Prereqs, then rerun |
| App behaves as if your changes don't exist | Stale workspace dist bundled into the dashboard | Prereq 2 |
| Backend webServer exits with `GOOGLE_CLIENT_ID ... is missing` | Ran without infisical | Wrap in `pnpm exec infisical run --env=dev --` |

## Writing e2e assertions — gotchas

- The dashboard registers a **service worker**: `page.waitForResponse` and `page.on("request")` never observe the app's API calls. Assert backend effects through helpers in `e2e/fixtures/db.ts` instead (imported from `$e2e/fixtures`; its TestRuntime exposes Prisma and `RedisClientService` — add a small exported helper there and diff state before/after the action, e.g. `getDownloadLinkSlugs`).
- **Headless Chromium clipboard is unreliable** (writes need durable user activation, reads need document focus): never assert clipboard contents — assert the state the action created (Redis keys, DB rows, UI feedback).
