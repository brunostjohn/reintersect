---
name: dev-stacks
description: Reintersect worktree-scoped local development stack lifecycle and diagnostics. Use whenever starting or stopping local applications, preparing Postgres, Redis, Meilisearch, Zero, or Toxiproxy, obtaining service URLs or ports, running service-backed commands, validating browser, PWA, or MCP behavior, launching Playwright, debugging tmux or containers, exposing local webhooks, or cleaning stale worktree stacks.
---

# Worktree Dev Stacks

Use `pnpm stack` as the only local lifecycle entrypoint for Reintersect applications and stateful
services. Run commands from the worktree being changed. Never invent ports, Compose project names,
container names, volume names, or Portless aliases.

## Local database acceptance

`pnpm stack up`, `pnpm stack start`, and `pnpm stack sync` automatically run Prisma schema
synchronization with `--accept-data-loss` against the controller's verified worktree-local
Postgres database. This is the accepted development-stack path: do not pause to request a second
confirmation when that command is part of one of those stack operations.

This acceptance is deliberately narrow. It does not apply to direct Prisma commands, non-stack or
remote database URLs, or teardown operations (`reset`, `destroy`, `gc`, and `destroy --all`), which
still need their usual explicit destructive scope and approval.

## Start with status

Run this before starting or inspecting local services:

```sh
pnpm stack status --json
```

Interpret the result before acting:

| Status | Action |
| --- | --- |
| `not-running` | Start the required stack or use `up` when watchers are unnecessary. |
| `preparing` | Wait; another caller owns provisioning. Do not launch a competing supervisor. |
| `prepared` | Reuse infrastructure; run `start` or foreground `dev` if applications are needed. |
| `starting` | Wait and inspect status or logs; do not launch a competing supervisor. |
| `developing` | Reuse it when profiles match. Do not restart or reseed it. |
| `exited` | Read retained watcher output, then run matching `start` to respawn without reseeding. |

A `developing` stack whose required listeners are dead is reconciled by `start`: the controller
replaces only the verified watcher and preserves infrastructure, volumes, slot, ports, aliases, and
URLs. Use `pnpm stack restart` to request that watcher-only replacement explicitly.

Multiple callers in the same worktree may use `pnpm stack start`. A healthy matching stack is
returned as-is with the same URLs. The controller serializes lifecycle ownership, refuses profile
replacement, and does not reseed healthy infrastructure.

An active stack with different profiles must fail rather than replace its watcher. Report the
conflict; do not stop the stack merely to change profiles.

## LAN and phone testing

Stacks use shared Portless HTTPS LAN mode with worktree-specific `.local` names.
The shared public root certificate is installed once per phone; see
`docs/development.mdx` for certificate installation and the existing-proxy transition.
The proxy switch affects every worktree using that proxy. Do not automatically stop
a conflicting shared proxy during ordinary `start`; coordinate the one-time transition.
A restarted stack migrates its saved URLs without reseeding its database.

## Choose the command

For ordinary agent work, use `pnpm stack start`. The root `pnpm dev` script is an alias for that
same convergent workflow. Treat `up`, foreground `dev`, `restart`, `destroy`, and `reset` as advanced
lifecycle controls, not alternative ways to begin routine work.

| Need | Command |
| --- | --- |
| Dashboard, backend, worker, and share app | `pnpm stack start` |
| HTTPS PWA development worker | `pnpm dev:portless` |
| Optional application | `pnpm stack start --profile <name>` |
| Infrastructure without watchers | `pnpm stack up` |
| Foreground watchers | `pnpm stack up`, then `pnpm stack dev` |
| Service URLs and ports | `pnpm stack urls --json` |
| Recent watcher output | `pnpm stack tail` |
| Watcher-only restart preserving data | `pnpm stack restart` |
| Synchronize database changes with Zero stopped | `pnpm stack sync`; add `--dry-run` to preview |
| Follow watcher output | `pnpm stack tail --follow` |
| Interactive tmux session | `pnpm stack attach` |
| Container output | `pnpm stack logs` or `pnpm stack logs -f` |
| Stack-scoped command | `pnpm stack exec -- <command>` |
| Playwright | `pnpm stack e2e <playwright arguments>` |
| Inbound API webhook | `pnpm stack tunnel api --provider ngrok` |
| Preview or destroy stale stacks, state litter, and orphan projects | `pnpm stack gc --dry-run`, then `pnpm stack gc` |
| Preview or destroy every registered stack | `pnpm stack destroy --all --dry-run`, then `pnpm stack destroy --all` |

Profiles are `landing`, `memo`, `previews`, `desktop`, `mobile`, and `observability`. Pass every
required profile to one `start` invocation. Do not launch package dev scripts separately to add a
service to an active stack.

The public share app (`apps/shared`) is part of the default set, not a profile. Every stack serves
it at `https://shared.<slug>.reintersect.local:1355` (`browser.shared` in `urls --json`), on the
leased port in `STACK_SHARED_PORT`, and publishes that origin as `STACK_SHARED_URL`. `shareUrl`
(`@reintersect/effect/utils`) reads it in both the backend and the worker, which build Connect
viewer and invite links and call recap links on it, and the dashboard derives the same host from
its Portless origin. Links built locally therefore open the local share app at `/call/<token>`,
`/connect/<connectionId>/<key>` or `/connect/join/<token>`. The share app reaches the backend through
its own Vite proxy at `/__api` (server loads use `http://127.0.0.1:$STACK_BACKEND_PORT`). A stack that was already `developing` before the share app existed is
reconciled by the next `start`: the checkout drift or the missing share listener replaces only the
watcher, and the alias is registered on the same call. No `restart`, reset, or reseed is needed.

## Discord Connect in a stack

The stack's worker opens the Discord Gateway for the "Reintersect Connect (Dev)" app whenever
Infisical `dev` provides `DISCORD_CONNECT_BOT_TOKEN`; without it the worker logs "Discord gateway
off" and Discord peers get no inbound events. One worker process per Redis holds the
`connect-discord-gateway` lease and the connection.

- **Identify budget.** Discord allows 1,000 IDENTIFYs a day per bot token and resets the token
  when that runs out, which breaks every stack and the Dev app at once. The holder keeps its
  session in the stack's Redis (`reintersect::connect-discord::session`, saved every 5 seconds and
  on shutdown), so a `bun --watch` restart or a `pnpm stack restart` RESUMEs instead of
  identifying again. Each fresh IDENTIFY increments
  `reintersect::connect-discord::identifies::<UTC date>` and logs a warning from 800 on, counting
  Discord's own session start limit too, so identifies from other worktrees show up. Nothing stops
  the worker at the limit. Avoid loops that clear Redis or kill the worker faster than a session
  can be saved, and keep only the stacks that need Discord running: every stack's worker connects
  with the same Dev token.
- **Interactions need a tunnel.** Slash commands and buttons arrive over HTTP at
  `{backend}/connect/discord/interactions`, and Discord cannot reach a Portless alias. Run
  `pnpm stack tunnel api --provider ngrok`, then set the Dev app's Interactions Endpoint URL in the
  Discord Developer Portal to `<ngrok origin>/connect/discord/interactions`. Discord verifies the
  URL with a signed PING when it is saved, and also sends deliberately bad signatures that must
  answer 401, so the backend must be running with `DISCORD_CONNECT_PUBLIC_KEY` before saving. A new
  ngrok URL means updating the field again; only one URL is live per app, so the last worktree to
  save it receives every interaction.
- **OAuth redirects stay local.** The install and viewer sign-in redirects
  (`{backend}/connect/discord/oauth/callback` and `{backend}/connect/view/auth/discord/callback`)
  are browser redirects, so they use the worktree's Portless API alias; a new worktree needs its
  alias added to the Dev app's redirect list.
- **Registering commands.** The global `/reintersect` command is registered per app, not per
  stack, and only needs rerunning when its definition changes:
  `infisical run --env=<env> -- pnpm --filter @reintersect/backend discord:connect:register-commands`,
  with `<env>` `dev`, `staging` or `prod`.

## Service-backed commands

Run seeds, load generators, diagnostics, and service clients through `stack exec` so the leased
endpoints override shared Infisical values. Schema mutations are blocked through this generic path;
use `stack sync` for them so Zero is stopped first. Permitted Prisma commands and `db:*` scripts
receive the stack's local database endpoint and Prisma consent environment automatically.

```sh
pnpm stack exec -- pnpm --filter @reintersect/database db:loadtest
pnpm stack exec -- pnpm --filter @reintersect/database db:seed
```

Stack environments pre-set `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`, so Prisma's AI-agent
guard does not interrupt `stack up`, `start`, `reset`, `sync`, or `e2e`. That consent covers only
the worktree-local databases the controller owns, all of which are disposable. It does not
authorize a destructive Prisma command against any other database, and a value set in the shell
still wins. Running `prisma db push`, `migrate dev`, or `migrate reset` outside the controller
remains a destructive action that needs its own approval.

Direct package tests, typechecks, builds, and code generation remain valid when they do not access
local services. Mintlify preview also remains independent. If a command opens Postgres, Redis,
Meilisearch, Zero, the backend, worker, or an application URL, use the stack.

## Playwright

Pass Playwright arguments directly after `e2e`; do not insert `--`:

```sh
pnpm stack e2e apps/dashboard/e2e/authenticated/feature.spec.ts \
  --project="authenticated chromium"
```

The share app has its own suite. Select it with `STACK_E2E_APP=shared`, which runs
`apps/shared/playwright.config.ts` against the same services with the share app in place of the
dashboard:

```sh
STACK_E2E_APP=shared pnpm stack e2e --project=chromium --project="authenticated chromium"
```

The controller owns the worktree's E2E Compose project, ports, managed processes, seed, and final
cleanup. Ownership is exclusive for the complete run: a second E2E invocation in the same worktree
fails before teardown, while different worktrees remain independent. Do not run the deleted shell
supervisor, choose a Compose project, reuse dev ports, or manually tear down E2E resources.

The run reclaims its own leased E2E backend, worker, dashboard, and share app ports before and after each run,
so a previous interrupted run does not have to be cleaned up by hand. Do not `lsof` and `kill` those
ports yourself; reclamation only terminates a holder whose working directory is inside the worktree,
and any other listener fails the run by name. That failure is a real conflict worth diagnosing
rather than forcing.

`webServer.command` in `apps/dashboard/playwright.config.ts` invokes the controller binary directly
and must stay that way. Playwright signals the webServer's whole process group, and a `pnpm` or
other wrapper in that group dies on the signal and takes the Effect runtime with it, so no scope
finalizer runs and every managed server is orphaned on its leased port.

The run ends with an `E2E PASSED` or `E2E FAILED (exit N)` line. Never read a piped run's status
from the pipeline: `pnpm stack e2e ... | tail -80` returns `tail`'s status and reports a hard
failure as success. Use `set -o pipefail`, or read the status line.

## Diagnostics and output safety

- Use `status --json` and `urls --json` for machine-readable, secret-free state.
- Use `tail` for the last 500 watcher lines without attaching tmux. Pass `--lines <count>` for a
  different bound or `--all` for the complete current-run log. Reserve `attach` for interactive
  humans.
- Use `tail` for host watchers and `logs` for containers; do not conflate them.
- Treat human log streams as potentially sensitive. Do not paste credentials, tokens, cookies, or
  signed URLs into responses.
- Diagnose the first failed boundary before resetting anything. A watcher exit retains its pane
  and infrastructure for inspection.

## Checkout and database drift

The lease records the checkout HEAD, workspace/package-graph inputs, and database inputs used to
launch the watcher. Ordinary checkout drift causes `start` to replace only the watcher. Database
drift is a hard fence because Zero cannot remain active across an uncontrolled schema change.
While the watcher is running, the controller checks those database inputs and stops Zero plus the
watcher when they drift; it does not guess that an edited schema has already been applied.

Use `pnpm stack sync` to stop the watcher and Zero, generate Prisma clients, apply
`prisma db push --accept-data-loss`, restart Zero, and then start the watcher. It retains the
database volume and does not reseed, but the schema operation may alter or drop unseeded data. Add
`--dry-run` to preview without changing anything. Use `pnpm stack reset` instead when a completely
fresh seeded database is intended.

## Configuration loaded only at startup

Watchers hold the Tailwind JS config from process start. Edits to
`config/tailwind-config/index.js` (`theme.extend.keyframes`, `animation`, colors, spacing) never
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

- `pnpm stack destroy` destroys only the current worktree's verified session, aliases, containers,
  volumes, and lease.
- Teardown and reset drop the Postgres volume, so they destroy every row the seed does not
  recreate, OAuth integration connections and their stored tokens included. Say that explicitly
  when asking for approval; "reseeds the database" reads as seed-owned data only.
- `pnpm stack reset` performs that teardown and recreates the stack from schema and seed while
  keeping the same lease, slot, ports, and aliases.
- `pnpm stack gc` is destructive and may remove only entries the controller proves stale:
  dead-worktree leases, state-directory litter with dead owner pids, `rei-*` Compose projects whose
  lease and compose directory are both gone, and a live worktree's `rei-<slug>-e2e` project when no
  live process owns its E2E lifecycle. It never touches that worktree's dev project, volumes, or
  Portless aliases. Failures are reported per entry without blocking the rest.
- `pnpm stack destroy --all` is the explicit global recovery boundary. It blocks new stack
  and E2E claims, stops every verified registered owner, removes every registered dev/E2E project
  and volume, runs proven-orphan cleanup, clears controller artifacts, and leaves an empty valid
  registry. It continues across targets and reports partial failures. It destroys all unseeded
  local rows, including stored integration/OAuth connections and tokens.
- Global cleanup never prunes Git worktree metadata or touches unrelated Docker projects.
- Never run direct `docker compose down`, delete stack volumes, kill processes by guessed ports or
  names, stop global Portless, or remove another worktree's aliases.

External development integrations remain shared. Email, billing, storage, and other provider
side effects can cross worktrees even when local state is isolated.
