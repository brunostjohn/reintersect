---
name: dev-stacks
description: Reintersect worktree-scoped local development stack lifecycle and diagnostics. Use whenever starting or stopping local applications, preparing Postgres, Redis, Meilisearch, Zero, or Toxiproxy, obtaining service URLs or ports, running service-backed commands, validating browser, PWA, or MCP behavior, launching Playwright, debugging tmux or containers, exposing local webhooks, or cleaning stale worktree stacks.
---

# Worktree Dev Stacks

Use `pnpm stack` as the only local lifecycle entrypoint for Reintersect applications and stateful
services. Run commands from the worktree being changed. Never invent ports, Compose project names,
container names, volume names, or Portless aliases.

## Start with status

Run this before starting or inspecting local services:

```sh
pnpm stack status --json
```

Interpret the result before acting:

| Status | Action |
| --- | --- |
| `not-running` | Start the required stack or use `up` when watchers are unnecessary. |
| `prepared` | Reuse infrastructure; run `start` or foreground `dev` if applications are needed. |
| `starting` | Wait and inspect status or logs; do not launch a competing supervisor. |
| `developing` | Reuse it when profiles match. Do not restart or reseed it. |
| `exited` | Read retained watcher output, then run matching `start` to respawn without reseeding. |

A `developing` stack whose service boundary is dead — a watcher pane still runs but its
application no longer listens (wedged Vite restart, crashed dev server) — cannot be repaired
with `start`: `start` fails against an active session. Diagnose the broken pane first, then run
`pnpm stack stop` followed by `pnpm stack start`; the restart reseeds.

An active stack with different profiles must fail rather than replace its watcher. Report the
conflict; do not stop the stack merely to change profiles.

## Choose the command

| Need | Command |
| --- | --- |
| Dashboard, backend, and worker | `pnpm dev` |
| HTTPS PWA development worker | `pnpm dev:portless` |
| Optional application | `pnpm stack start --profile <name>` |
| Infrastructure without watchers | `pnpm stack up` |
| Foreground watchers | `pnpm stack up`, then `pnpm stack dev` |
| Service URLs and ports | `pnpm stack urls --json` |
| Watcher output (full log, scrollable) | `pnpm stack tail` |
| Follow watcher output | `pnpm stack tail --follow` |
| Interactive tmux session | `pnpm stack attach` |
| Container output | `pnpm stack logs` or `pnpm stack logs -f` |
| Stack-scoped command | `pnpm stack exec -- <command>` |
| Playwright | `pnpm stack e2e <playwright arguments>` |
| Inbound API webhook | `pnpm stack tunnel api --provider ngrok` |
| Preview stale stacks, state litter, and orphan projects | `pnpm stack gc` |

Profiles are `mcp`, `connect`, `landing`, `desktop`, `mobile`, and `observability`. Pass every
required profile to one `start` invocation. Do not launch package dev scripts separately to add a
service to an active stack.

## Service-backed commands

Run migrations, seeds, load generators, diagnostics, and service clients through `stack exec` so
the leased endpoints override shared Infisical values:

```sh
pnpm stack exec -- pnpm --filter @reintersect/database db:loadtest
pnpm stack exec -- pnpm --filter @reintersect/database db:seed
```

Direct package tests, typechecks, builds, and code generation remain valid when they do not access
local services. Mintlify preview also remains independent. If a command opens Postgres, Redis,
Meilisearch, Zero, the backend, worker, or an application URL, use the stack.

## Playwright

Pass Playwright arguments directly after `e2e`; do not insert `--`:

```sh
pnpm stack e2e apps/dashboard/e2e/authenticated/feature.spec.ts \
  --project="authenticated chromium"
```

The controller owns the worktree's E2E Compose project, ports, managed processes, seed, and final
cleanup. Do not run the deleted shell supervisor, choose a Compose project, reuse dev ports, or
manually tear down E2E resources.

## Diagnostics and output safety

- Use `status --json` and `urls --json` for machine-readable, secret-free state.
- Use `tail` for watcher output; it prints the full log without attaching tmux and keeps working
  after the watcher exits. Reserve `attach` for interactive humans.
- Use `tail` for host watchers and `logs` for containers; do not conflate them.
- Treat human log streams as potentially sensitive. Do not paste credentials, tokens, cookies, or
  signed URLs into responses.
- Diagnose the first failed boundary before resetting anything. A watcher exit retains its pane
  and infrastructure for inspection.

## Configuration loaded only at startup

Watchers hold the Tailwind JS config from process start. Edits to
`config/tailwind-config/index.js` — `theme.extend.keyframes`, `animation`, colors, spacing — never
reach the served CSS until the stack restarts, and touching `apps/dashboard/tailwind.config.ts`
does not invalidate it. Edits to `config/tailwind-config/styles.css` do hot-reload.

The failure is silent: the class lands on the element and unit tests pass while nothing animates.
Separate the two cases before assuming a component bug:

```sh
curl -s "http://127.0.0.1:<dashboard port>/@fs$PWD/config/tailwind-config/styles.css?direct" \
  | grep -E "animate-your-new-utility|your-plain-css-edit"
```

A plain-CSS edit present with the theme-derived utility absent means a stale config, so restart
before browser verification.

## Teardown safety

Persistent stacks are reusable worktree state. Leave a stack running after validation unless the
user explicitly requests teardown or an approved task requires a fresh disposable state.

- `pnpm stack stop` destroys only the current worktree's verified session, aliases, containers,
  volumes, and lease.
- Teardown and reset drop the Postgres volume, so they destroy every row the seed does not
  recreate — OAuth integration connections and their stored tokens included. Say that explicitly
  when asking for approval; "reseeds the database" reads as seed-owned data only.
- `pnpm stack reset` performs that teardown and recreates the stack from schema and seed while
  keeping the same lease, slot, ports, and aliases.
- `pnpm stack gc --apply` is destructive and may remove only entries the controller proves stale:
  dead-worktree leases, state-directory litter with dead owner pids, and `rei-*` Compose projects
  whose lease and compose directory are both gone. Failures are reported per entry without
  blocking the rest.
- Never run direct `docker compose down`, delete stack volumes, kill processes by guessed ports or
  names, stop global Portless, or remove another worktree's aliases.

External development integrations remain shared. Email, billing, storage, and other provider
side effects can cross worktrees even when local state is isolated.
