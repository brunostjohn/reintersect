# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Founder-led startup teams (confirmed 2026-09-01): founders/leadership plus their whole team at startups and scale-ups — everyone posts, decides, and works with agents. Roles in product terms: workspace members (org roles include `admin`/`owner` for billing and administration), circle roles `owner`/`admin`/`member`, decision participant roles `action_owner`/`contributor`. Agent conversations are shared with `read`/`readWrite` permission; agent generations run on the triggering member's own credentials and quota, never the conversation owner's.

## Product Purpose

Reintersect is a collaboration hub for purposeful communication: teams discuss in circle posts and replies, extract grounded Decisions from those discussions, and hand execution to shareable AI agents — "Discuss. Decide. Do." The dashboard (app.reintersect.com) is the primary product surface: a static SvelteKit SPA and installable PWA, also packaged unchanged by the Electron desktop app. The product is pre-launch and waitlist-gated; access is subscription-gated (30-day trial on workspace creation, plans `cartographer`/`cartographer_partner`).

## Positioning

Confirmed arc (user's words, 2026-09-01): **discuss (comms app) → decide (system of record) → do (multiplayer agent harness)**. Each stage feeds the next and future work must preserve the whole progression:

- **Discuss** — circle posts and replies replace noisy chat; "say less, do more."
- **Decide** — the decisions pipeline (gather → extract → compose) turns a post and its replies into a grounded, immutable, versioned Decision with rationale, evidence, option dispositions, owned action items, review triggers, and quoted sources. This makes Reintersect the system of record.
- **Do** — a multiplayer agent harness: agents live inside team context, are shareable to members and circles, run transparently ("no AI black boxes" — generated content is always visible and checkable), and act through connections (owned GitHub/Linear providers plus the Composio toolkit catalogue), MCP, and coding workspaces.

## Operating Context

Teams already living in chat tools, meetings, and scattered docs; the landing problem framing targets overcommunication and lost context. Adjacent factual surfaces: public API + TypeScript SDK (`@reintersect/sdk`, published) with a JSX document runtime for submitting living documents; a hosted MCP server (OAuth 2.1, workspace-bound) exposing search and conversation tools; web push notifications and an offline-capable service worker; DMs under People; personal Lists and post Drafts.

## Capabilities and Constraints

- Dashboard areas: home feed, Circles (post boards), Agents (collaborative conversations), People (directory + DMs), Lists, Drafts, Search ("Search or ask a question…"), Notifications, Settings (personal/workspace/circle/developer incl. connectors, env vars, MCP, API keys, billing, invites).
- Decisions are immutable versioned revisions rendered as Tiptap documents; "decision" is the canonical noun (never "resolution").
- Coding workspaces (in development on branch `rei-coding-time`, unmerged as of 2026-09-01): agents open sandboxed repositories, read/search/edit files, run commands, commit, and submit draft pull requests.
- Calls (behind the `calls` flag): a conversation can hold one live video call at a time, started instantly or scheduled with invites; guests without an account join from a link once a circle member is present; after the call, each microphone is transcribed and the call gets a cited summary that also feeds memory. Anyone in the call can turn on live captions for themselves, and the organiser or a circle admin can take the call off the record, which pauses transcription for everyone. Deliberately out of scope: video recording, breakout rooms, an app-wide call dock, and an agent in the call.
- Dashboard reads synchronize through Zero; the app is expected to work as an installed PWA with offline navigation.
- Terminology is binding (docs/reference/glossary.mdx): **Workspace** (never "organization" in UI), **Circle** (DB: team), **Member**/**People**, **Conversation** (circle post; DB: post), **Reply** (DB: comment), **Decision**, **Agent**/**Conversation**, **Connection**/**Connector**, **Integration**, **Toolkit**, **List**, **Draft**. The agent noun is a user preference (`agent`/`clanker`/`meeseeks`) — UI copy must interpolate it, not hard-code "agent".

## Brand Commitments

- Name: **Reintersect**. Domains: reintersect.com, app.reintersect.com, api.reintersect.com, desktop.reintersect.com.
- Logos and PWA icon set exist (apps/dashboard/static, docs/logo); fonts in use: Geist Sans (interface), Instrument Serif (accent) per docs/reference/brand.mdx; brand primary `#773AED` family. Recorded as incumbent facts, not a visual directive.
- Product voice (observed, dashboard): plain, calm, second person, short sentences; errors state what failed and offer a retry without apologizing. Marketing voice is punchier ("Discuss. Decide. Do.", "Stop the mess before it happens.").

## Evidence on Hand

- **No real customer testimonials, logos, or case studies.** The landing testimonial section is unmodified template placeholder content (stock avatars, fictitious names) and must not be treated as evidence or reproduced; one anonymized quote ("A founder preparing for scale") is the only plausibly real one. Future work must not fabricate customers, metrics, or press.
- Real supporter logos: Dogpatch Labs and Founders (landing hero).
- Real assets: landing app screenshots (window.png, postExampleDark/Light.png), seeded "Sandbox" workspace with realistic founder-team content (packages/database/seed).
- Landing statistics (90% misaligned, 88% of week communicating, $12,506/employee/year) are marketing claims already published on the landing page; do not extend them.

## Product Principles

1. Preserve the discuss → decide → do arc: every surface should move a team toward a recorded decision or a completed action, not more chat.
2. The record outranks the feed: decisions and documents are versioned, grounded, and quotable; never present AI output that can't be traced to its sources.
3. Agents are multiplayer and transparent: shared context, per-member credentials, visible work — never a private black box.
4. Fit technology around human interaction: fewer, calmer, more purposeful touchpoints; noise reduction is a feature, not a byproduct.
5. Hackable by default: the API, SDK, MCP, and connections are product surface, not afterthoughts.

## Accessibility & Inclusion

Explicitly undecided (confirmed 2026-09-01): no accessibility standard is committed yet. Future work must not invent or claim one; note that several Svelte a11y lint rules are currently downgraded to warnings pending triage.
