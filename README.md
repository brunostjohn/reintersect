<a id="readme-top"></a>

<div align="center">
  <a href="https://github.com/brunostjohn/reintersect">
    <img src="assets/app-icon.png" alt="Reintersect logo" width="96" height="96">
  </a>

  <h3 align="center">Reintersect</h3>

  <p align="center">
    Team chat built for post-AI work.
    <br />
    Reintersect has shut down. The full monorepo is public here so people can read it and learn from it.
    <br />
    <br />
    <strong>Archived &middot; Source-available, read-only</strong>
    <br />
    <br />
    <a href="#about-the-project">About</a>
    &middot;
    <a href="#what-we-built">What we built</a>
    &middot;
    <a href="#architecture">Architecture</a>
    &middot;
    <a href="#repo-map">Repo map</a>
    &middot;
    <a href="#can-i-run-this">Can I run this?</a>
    &middot;
    <a href="#license">License</a>
  </p>
</div>

<details>
  <summary>Table of Contents</summary>
  <ol>
    <li><a href="#about-the-project">About the project</a></li>
    <li><a href="#what-we-built">What we built</a></li>
    <li><a href="#architecture">Architecture</a></li>
    <li><a href="#repo-map">Repo map</a></li>
    <li><a href="#can-i-run-this">Can I run this?</a></li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
    <li><a href="#acknowledgments">Acknowledgments</a></li>
  </ol>
</details>

## About the project

<p align="center">
  <img src="assets/screenshot-landing.png" alt="Reintersect landing page" width="840">
</p>

[Fabia](https://www.linkedin.com/in/fabiabecaus/), [Austin](https://www.linkedin.com/in/austinpowersdev/), and I built Reintersect between early 2025 and late 2026 because we noticed post-AI work looks very different from how it used to. When everyone on a team is working with agents, normal team chat breaks down fast: conversations pile up, decisions get buried in threads, nobody remembers what was agreed yesterday, and half the day goes to copying context between Slack, docs, tickets, and agent prompts.

We built Reintersect to fix that. You talked in a group chat the way you already do, and the product structured the stream in the background into tracked conversations, cited decision records, living documents, and a shared workspace context graph that both teammates and agents could read.

In the end, we built some really impressive technology, but we couldn't turn it into a sustainable business and had to wind the company down. I'm honestly proud that three people built all of this: 12 apps, 42 packages, 317 database models, sync across web, desktop, and mobile, multiplayer agent-maintained documents, live call transcription, and an apps runtime. I'm putting the repo out in the open so people can dig through it and learn from how it was put together.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## What we built

### Structured chat

<p align="center">
  <img src="assets/screenshot-circle-chat.png" alt="Reintersect circle chat stream with inline structured topic chips" width="840">
</p>

Every circle works like a normal group chat, and a background structuring pipeline turns that stream into tracked conversations. Messages get filed into topics automatically, each conversation gets a title, a "where it stands" line, and a live status (Discussing, Waiting on someone, Agreed, Doing, Decided, Done, Quiet), and the same data powers Chat, List, Table, and Board views.

- **Structuring pipeline:** [`packages/chat-structuring`](packages/chat-structuring) holds the pure, browser-safe core; [`apps/background-jobs/src/circleChat`](apps/background-jobs/src/circleChat) runs the quiet-window placement cascade, card refreshes, and proactive nudges.
- **UI & optimistic placement:** [`packages/zero/src/mutations/circleChat`](packages/zero/src/mutations/circleChat) and [`apps/dashboard/src/lib/components/circleChat`](apps/dashboard/src/lib/components/circleChat).

### Decisions

<p align="center">
  <img src="assets/screenshot-decisions.png" alt="Reintersect circle chat and Decision card in the conversation pane" width="840">
</p>

When a conversation reaches agreement, Reintersect drafts a Decision attached to the thread. It records what was chosen, what was ruled out, who owns the follow-up, and inline citations back to the messages and files that led there, with revision and superseding history when the team changes its mind later.

- **Domain & worker pipeline:** [`packages/decisions`](packages/decisions) and [`apps/background-jobs/src/decisions`](apps/background-jobs/src/decisions).
- **Viewer & blocks:** [`apps/dashboard/src/lib/components/teams/postView`](apps/dashboard/src/lib/components/teams/postView) and [`apps/dashboard/src/lib/components/circleChat/pane`](apps/dashboard/src/lib/components/circleChat/pane).

### Stories

<p align="center">
  <img src="assets/screenshot-stories.png" alt="Reintersect living Story document with live blocks and activity" width="840">
</p>

Stories string related conversations from multiple circles, calls, Decisions, DMs, agent chats, and coding sessions into one living document per theme (like "Mobile app launch" or "Pricing v2"). A background writer keeps each story current, and anyone with access can edit it live with multiplayer cursors, run `/agent` inside the document, or steer a selection. Private sections stay gated per reader group using invisible anchors in the Yjs document so everyone sees one coherent doc without leaking private circles.

- **Document lens & collab server:** [`packages/story-doc`](packages/story-doc), [`packages/hocuspocus-svelte`](packages/hocuspocus-svelte), and [`apps/backend/src/collab`](apps/backend/src/collab).
- **Theme detection & background writer:** [`apps/background-jobs/src/stories`](apps/background-jobs/src/stories).

### Calls, recordings & in-call context

<p align="center">
  <img src="assets/screenshot-calls.png" alt="Reintersect live video call with live captions and real-time in-call Context panel" width="840">
</p>

Every conversation can open a live LiveKit video call (with guest join links) or record voice memos straight in chat, panes, and DMs. While a call runs, a hidden server-side listener joins the room, streams each microphone track to Deepgram for live transcription, and runs a minute-by-minute structured pass that powers an in-call Context panel: surfacing relevant past decisions and open commitments as people talk, Rewind and Echo, absent-seat catch-ups, and one-tap gestures ("On the record", "Do it now", ticking off agreed items). When the call ends, a cited summary with owners and next steps files back into the conversation and renders publicly via [`packages/recap-svelte`](packages/recap-svelte).

For recordings, voice memos, and multi-speaker rooms, we built a custom speaker diarization and voice recognition service on Modal ([`machine-learning/voice-id`](machine-learning/voice-id)) running NVIDIA Nemotron 3 Diarization (both low-latency streaming and offline modes) alongside WeSpeaker ResNet34-LM 256-d ONNX embeddings to match speakers against stored voiceprints. Voice memos transcribe, attribute speakers, summarize, and file their topics into conversations automatically.

- **Calls lifecycle & recaps:** [`packages/calls`](packages/calls), [`packages/effect/src/calls`](packages/effect/src/calls), [`apps/background-jobs/src/calls`](apps/background-jobs/src/calls), and [`docs/architecture/calls.mdx`](docs/architecture/calls.mdx).
- **Voice recognition & memos:** [`machine-learning/voice-id`](machine-learning/voice-id), [`packages/voice`](packages/voice), and [`docs/architecture/voice.mdx`](docs/architecture/voice.mdx).

### Connect

<p align="center">
  <img src="assets/screenshot-connect.png" alt="Reintersect Connect circle connections across Slack and Reintersect workspaces with read-only link" width="840">
</p>

Connect lets a team share a circle with another Reintersect workspace, an external Slack channel, or a Discord channel (text, announcement, forum, or media) without forcing partners to switch tools. Each Reintersect side keeps its own circle; Postgres capture triggers write origin mutations once into a `ConnectDelivery` outbox, and per-peer leased worker lanes fan out posts, replies, reactions, Decisions, and mirrored calls (`ConnectCallMirror`) without forwarding loops. Internal replies stay on their own side and never cross.

External Slack and Discord participants get an HMAC-keyed read-only viewer on [`apps/shared`](apps/shared) gated by the synced channel roster, and teams moving over can run a 90-day Slack or Discord archive import straight through the structuring, memory, and Stories pipelines.

- **Replication & bridges:** [`packages/database/src/dbObjects`](packages/database/src/dbObjects), [`apps/backend/src/connect`](apps/backend/src/connect), [`apps/background-jobs/src/connect`](apps/background-jobs/src/connect), [`packages/connect-svelte`](packages/connect-svelte), and [`docs/architecture/connect.mdx`](docs/architecture/connect.mdx).
- **History imports:** [`packages/chat-import`](packages/chat-import), [`packages/slack-export`](packages/slack-export), and [`packages/discord-export`](packages/discord-export).

### SDK & apps platform

<p align="center">
  <img src="assets/screenshot-apps.png" alt="Reintersect app streams showing Deploy Bot, Linear, and GitHub events grouped by thread" width="840">
</p>

Developers can extend Reintersect with interactive blocks, link references, slash commands, message actions, event subscriptions, custom routes, and MCP servers using `@reintersect/sdk` (available in both Promise and Effect flavours). Blocks are authored with a custom JSX runtime (`@reintersect/jsx`) that compiles components into typed block UI trees rendered inside TipTap across chat, DMs, Connect mirrors, and Slack.

Apps can run self-hosted over signed webhook deliveries or deploy directly to Reintersect's hosted Cloudflare Workers runtime (`apps/app-runtime`, with a dispatcher and egress gateway), backed by versioned manifests, OAuth install consent, sealed per-environment secrets, a `reintersect` CLI (`reintersect dev` plus a testing kit), project scaffolding, and GitHub OIDC deploys.

- **SDK, JSX & tooling:** [`packages/api`](packages/api), [`packages/sdk`](packages/sdk), [`packages/jsx`](packages/jsx), [`packages/create-reintersect`](packages/create-reintersect), and [`packages/deploy-action`](packages/deploy-action).
- **Hosted runtime & docs:** [`apps/app-runtime`](apps/app-runtime), [`docs/architecture/apps-platform.mdx`](docs/architecture/apps-platform.mdx), and customer docs in [`docs-public/`](docs-public/).

### Cloud agents

<p align="center">
  <img src="assets/screenshot-cloud-agents.png" alt="Reintersect multiplayer cloud coding agent editing files while teammates steer it live" width="840">
</p>

Teams can spin up cloud coding agents directly from a chat or conversation (`@Reintersect`, execute runs on a post, or a dedicated agent chat) and run either Reintersect's own agent or the real **Claude Code** and **Codex** CLIs inside per-conversation Vercel Sandboxes. An `@ai-sdk/harness` WebSocket bridge streams tool activity, subagents, compaction, and file diffs back through resumable streams, persists CLI session state across worker restarts, and supports opening multiple pull requests from a single conversation.

Agent conversations are multiplayer: teammates with access can watch runs live, steer mid-turn, answer interactive agent questions, approve sensitive tool calls, and use connected MCP servers and workspace apps. Each turn runs on the triggering member's own linked Claude or ChatGPT accounts (with per-user failover across multiple accounts), while credentials, memory recall tokens, and git pushes to GitHub or `code.storage` are brokered outside the sandbox so the container never holds raw secrets.

- **Agent runtime & harnesses:** [`apps/background-jobs/src/ai`](apps/background-jobs/src/ai), [`apps/background-jobs/src/ai/harness`](apps/background-jobs/src/ai/harness), [`apps/background-jobs/src/hostedRepositories`](apps/background-jobs/src/hostedRepositories), and [`apps/backend/src/agentApprovals`](apps/backend/src/agentApprovals).
- **Dashboard & docs:** [`apps/dashboard/src/lib/components/agents`](apps/dashboard/src/lib/components/agents), [`docs/architecture/ai.mdx`](docs/architecture/ai.mdx), [`docs/architecture/agent-collaboration.mdx`](docs/architecture/agent-collaboration.mdx), and [`docs/architecture/hosted-repositories.mdx`](docs/architecture/hosted-repositories.mdx).

### Context graph, local coding agents & evals

- **Context graph & agent memory:** [`packages/agent-memory`](packages/agent-memory) and [`apps/background-jobs/src/ai`](apps/background-jobs/src/ai) extract facts from conversations, calls, and connected tools so answers, Meilisearch multimodal search, cloud agents, and local coding agents stay current with what the team decided.
- **Local coding agent MCP & plugin:** Local Claude Code, Codex, Cursor, and OpenCode sessions connect over Better Auth OAuth + MCP to recall scoped workspace and repository memory on each prompt and ship redacted session summaries back for extraction. See [`docs/architecture/coding-agents.mdx`](docs/architecture/coding-agents.mdx) and [`docs/architecture/mcp.mdx`](docs/architecture/mcp.mdx).
- **AI eval suite:** [`apps/background-jobs/src/evals`](apps/background-jobs/src/evals) covers structuring, Stories, Decisions, memory, call summaries, voice, chat imports, and coding runs.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Architecture

Everything shares one domain model across a Bun + Effect backend, a Rocicorp Zero sync layer, BullMQ workers, and Svelte 5 / React Native / Electron clients. For the full engineering handbook, start in [`docs/architecture/system.mdx`](docs/architecture/system.mdx) and the 42 deep dives under [`docs/architecture/`](docs/architecture/).

```mermaid
flowchart TD
  Dashboard[Dashboard: Svelte 5 SPA]
  Desktop[Desktop: Electron Forge]
  Mobile[Mobile: Expo / React Native]
  Share[Share app: SvelteKit SSR]
  Backend[Backend: Bun + Effect Platform]
  Zero[Zero cache & sync]
  Worker[Workers: Bun + Effect + BullMQ]
  DB[(Postgres)]
  Redis[(Redis)]
  Search[(Meilisearch)]
  Storage[(R2 / S3)]

  Desktop --> Dashboard
  Dashboard --> Backend
  Dashboard --> Zero
  Mobile --> Backend
  Mobile --> Zero
  Share --> Backend
  Backend --> DB
  Backend --> Redis
  Backend --> Search
  Backend --> Storage
  Zero --> DB
  Zero --> Redis
  Worker --> DB
  Worker --> Redis
  Worker --> Search
```

### Stack choices worth looking at

- **Effect everywhere on the server:** [`apps/backend`](apps/backend), [`apps/background-jobs`](apps/background-jobs), and [`packages/effect`](packages/effect) are written in Effect on Bun. Services compose via `Effect.Service` and layers, domain errors use serializable `Schema.TaggedError`, and routes use `@effect/platform` HttpApi and Effect RPC. Background jobs split cheap payload definitions (`jobDefinitions/`) from handler code (`jobs/`) so schedulers never import worker internals.
- **Local-first sync with Zero:** Dashboard and mobile reads go through [Rocicorp Zero](https://zero.rocicorp.dev) ([`packages/zero`](packages/zero), [`packages/zero-svelte`](packages/zero-svelte), [`packages/zero-virtual-list`](packages/zero-virtual-list)). Queries are registered with Effect Schema arg validation and shared ZQL authorization helpers, and mutations split into optimistic client mutators (`packages/zero/src/mutations`) and authoritative Effect server overrides (`apps/backend/src/mutations/server`) that run side effects after commit.
- **Three layers of data transport:** Zero for synced reads and optimistic mutations, Effect RPC for server-side logic and streaming (consumed via TanStack Query and `@effect-atom/atom`), and Effect HTTP API for multipart uploads, binary assets, and public customer endpoints.
- **One schema, four generated targets:** [`packages/database/prisma`](packages/database/prisma) owns 317 models across 39 Prisma files (299 migrations). One `prisma generate` pass emits Prisma Client, a custom Drizzle schema for hot SQL paths ([`packages/drizzle-prisma-generator`](packages/drizzle-prisma-generator)), Effect Prisma bindings, and the Zero sync schema.
- **Clients sharing one core:** [`apps/dashboard`](apps/dashboard) is a pure Svelte 5 SPA (`ssr = false`) bundled into both the PWA and [`apps/desktop`](apps/desktop) (Electron Forge). [`apps/mobile`](apps/mobile) is an Expo / React Native app on the same Better Auth + Zero layer. [`apps/shared`](apps/shared) is a separate SSR SvelteKit app for public call recaps, public stories, guest RSVPs, and Connect viewers so link unfurls and OG cards stay fast and unauthenticated.
- **Monorepo tooling:** pnpm workspaces with named catalogs (`effect`, `ai`, `react-native`), Turborepo, Biome with custom GritQL lint rules in [`lints/`](lints/), ICU message catalogs in [`packages/copy`](packages/copy), and worktree-isolated local stacks in [`packages/dev-stack`](packages/dev-stack).

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Repo map

### Apps (`apps/`)

| Path                                               | What it is                                                                                                                                                                     |
| :------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`apps/backend`](apps/backend)                     | Bun + Effect API server: Effect HttpApi & RPC, Better Auth, Zero query/mutation server, Yjs/Hocuspocus collab, file routes, and public `/v0` API                               |
| [`apps/background-jobs`](apps/background-jobs)     | Bun + Effect BullMQ worker: chat structuring, Stories writer, Decisions, memory extraction, live call listener, Connect gateways, search indexing, notifications, and AI evals |
| [`apps/dashboard`](apps/dashboard)                 | Main Svelte 5 / SvelteKit SPA (`adapter-static`) with Storybook stories covering most screens and component states                                                             |
| [`apps/desktop`](apps/desktop)                     | Electron Forge desktop wrapper around the dashboard build with custom protocol auth, IPC, and auto-updater                                                                     |
| [`apps/mobile`](apps/mobile)                       | Expo / React Native app (Expo Router, NativeWind, Zero, Better Auth)                                                                                                           |
| [`apps/shared`](apps/shared)                       | Public SSR SvelteKit app for call recaps, shared stories, guest RSVPs, Connect viewers, and OG images                                                                          |
| [`apps/landing`](apps/landing)                     | Marketing site (SvelteKit, interactive product scenes, WebGL dither effects)                                                                                                   |
| [`apps/app-runtime`](apps/app-runtime)             | Cloudflare Workers dispatcher and egress gateway for Reintersect-hosted apps                                                                                                   |
| [`apps/memo`](apps/memo)                           | Prerendered investor memo SvelteKit site                                                                                                                                       |
| [`apps/motion-videos`](apps/motion-videos)         | Remotion project for product motion videos                                                                                                                                     |
| [`apps/preview-url-proxy`](apps/preview-url-proxy) | Proxy worker for preview URLs                                                                                                                                                  |
| [`apps/rsvp-mail-worker`](apps/rsvp-mail-worker)   | Inbound calendar RSVP mail worker                                                                                                                                              |

### Notable packages (`packages/`)

| Path                                                                                                                                         | What it is                                                                                                        |
| :------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| [`packages/database`](packages/database)                                                                                                     | Prisma schema (39 files, 317 models), migrations, and generated Prisma, Drizzle, Effect, and Zero clients         |
| [`packages/effect`](packages/effect)                                                                                                         | Shared Effect services, layers, schemas, tagged errors, and test fixtures                                         |
| [`packages/zero`](packages/zero) / [`zero-svelte`](packages/zero-svelte) / [`zero-virtual-list`](packages/zero-virtual-list)                 | Shared Zero queries, optimistic client mutators, ZQL auth helpers, Svelte 5 bindings, and virtualized list engine |
| [`packages/chat-structuring`](packages/chat-structuring)                                                                                     | Pure, Effect-only core for structuring chat streams into conversations                                            |
| [`packages/story-doc`](packages/story-doc) / [`hocuspocus-svelte`](packages/hocuspocus-svelte)                                               | Story document lens, per-reader gating, and Yjs/Hocuspocus Svelte bindings                                        |
| [`packages/decisions`](packages/decisions) / [`agent-memory`](packages/agent-memory) / [`calls`](packages/calls) / [`voice`](packages/voice) | Shared domain logic and schemas for Decisions, workspace memory, live calls, and voice memos                      |
| [`machine-learning/voice-id`](machine-learning/voice-id)                                                                                     | Modal GPU service for speaker diarization (NVIDIA Nemotron 3) and voiceprint matching (WeSpeaker ResNet34-LM)     |
| [`packages/tiptap`](packages/tiptap) / [`tiptap-svelte`](packages/tiptap-svelte)                                                             | Cross-platform TipTap schema, static renderers, React Native support, and Svelte 5 editor node views              |
| [`packages/api`](packages/api) / [`sdk`](packages/sdk) / [`jsx`](packages/jsx)                                                               | Customer API contract, `@reintersect/sdk`, document JSX runtime, CLI, and app testing kit                         |
| [`packages/chat-import`](packages/chat-import) / [`slack-export`](packages/slack-export) / [`discord-export`](packages/discord-export)       | Slack and Discord archive parsers and provider-neutral history import                                             |
| [`packages/ui`](packages/ui) / [`ui-react-native`](packages/ui-react-native)                                                                 | Shared Svelte 5 (Bits UI) and React Native component libraries                                                    |
| [`packages/dev-stack`](packages/dev-stack)                                                                                                   | Worktree-scoped local dev stack controller (Docker Compose, Portless HTTPS aliases, tmux, Playwright)             |

See [`docs/repo-map.mdx`](docs/repo-map.mdx) for the rest of the 42 packages and config directories, and [`docs/architecture/`](docs/architecture/) for subsystem docs.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Can I run this?

The short answer is **not the whole product out of the box**.

Runtime secrets lived in Infisical (which is no longer active), and booting the full app end-to-end depends on external accounts and keys: Postgres, Redis, Meilisearch, Zero, R2/S3 storage, OpenRouter / LLM providers, Deepgram, LiveKit, Stripe, Resend, PostHog, Sentry, and Slack/Discord app credentials.

That said, several parts still run locally with just Node, Bun, and pnpm (`11.15.1`):

```sh
corepack enable
pnpm install
pnpm --filter @reintersect/database db:generate
```

- **Browse the UI in Storybook (no backend or secrets):**

  ```sh
  pnpm --filter @reintersect/dashboard storybook
  ```

  Most dashboard screens and components (Circle Chat, Board, Stories, Decisions, Activity, Agents, Settings) have Svelte Storybook stories backed by fake Zero providers and fixtures.

- **Run the marketing site locally:**
  ```sh
  DEV_NOVALIDATE_ENV=1 pnpm --filter @reintersect/landing exec vite dev
  ```
- **Run service-free unit tests:**
  Pure packages like `@reintersect/chat-structuring`, `@reintersect/story-doc`, `@reintersect/decisions`, `@reintersect/zero`, and `@reintersect/effect` run with Vitest without Docker or Infisical:
  ```sh
  pnpm --filter @reintersect/chat-structuring test
  pnpm --filter @reintersect/story-doc test
  ```
- **Read the engineering docs:**
  [`docs/`](docs/) is a Mintlify site covering architecture, Zero patterns, Effect conventions, calls, Stories, and the apps platform. You can read the `.mdx` files straight on GitHub.

If you do want to wire up the full backend and worker against your own keys, [`compose.yml`](compose.yml), [`packages/dev-stack`](packages/dev-stack), and [`docs/reference/env-vars.mdx`](docs/reference/env-vars.mdx) document every service and environment variable.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## License

**Source-available, read-only. All rights reserved.**

This repository is archived and read-only. Issues and pull requests are not being accepted. The source code is published so people can read it and learn from it; no license is granted to redistribute, host, or use this codebase commercially.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Contact

- **Bruno St John:** [@brunostjohn](https://x.com/brunostjohn) on X
- **Fabia Becaus:** [LinkedIn](https://www.linkedin.com/in/fabiabecaus/)
- **Austin Powers:** [LinkedIn](https://www.linkedin.com/in/austinpowersdev/) · [austinpowers.dev](https://austinpowers.dev/)

Project link: [github.com/brunostjohn/reintersect](https://github.com/brunostjohn/reintersect)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

## Acknowledgments

Built by Bruno St John, Fabia Becaus, and Austin Powers, with support from Jeff Dean and Leah Culver.

Reintersect stood on a lot of great open-source work:

- [Effect](https://effect.website) and [`@effect/platform`](https://github.com/Effect-TS/effect)
- [Rocicorp Zero](https://zero.rocicorp.dev)
- [Svelte 5](https://svelte.dev), [SvelteKit](https://kit.svelte.dev), and [Bits UI](https://bits-ui.com)
- [Bun](https://bun.sh), [Turborepo](https://turbo.build), and [Biome](https://biomejs.dev)
- [Prisma](https://www.prisma.io), [Drizzle](https://orm.drizzle.team), [Better Auth](https://www.better-auth.com), [BullMQ](https://docs.bullmq.io), and [Meilisearch](https://www.meilisearch.com)
- [TipTap](https://tiptap.dev), [Yjs](https://yjs.dev), and [Hocuspocus](https://tiptap.dev/product/hocuspocus)
- [Expo](https://expo.dev), [React Native](https://reactnative.dev), and [Electron](https://www.electronjs.org)
- [LiveKit](https://livekit.io), [Deepgram](https://deepgram.com), [Modal](https://modal.com), [Vercel Sandbox](https://vercel.com/docs/vercel-sandbox), [NVIDIA Nemotron 3 Diarization](https://huggingface.co/nvidia/Nemotron-3-Diarization), and [WeSpeaker](https://github.com/wenet-e2e/wespeaker)

<p align="right">(<a href="#readme-top">back to top</a>)</p>
