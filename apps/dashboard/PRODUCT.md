# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Founder-led startup teams (confirmed 2026-09-01): founders and leadership plus their whole team at startups and scale-ups. Everyone writes, decides, and works with agents. Roles in product terms: workspace members (org roles include `admin`/`owner` for billing and administration), circle roles `owner`/`admin`/`member`, decision participant roles `action_owner`/`contributor`. Agent conversations are shared with `read`/`readWrite` permission; agent generations run on the triggering member's own credentials and quota, never the conversation owner's. Circle chat (confirmed 2026-10-09) splits them by job: writers are everyone, typing the way they do in Slack or Discord, who won't write titles, pick places or polish; readers are founders, new joiners, people back from a day away, and agents, who need to know where things stand without scrolling the chat.

## Product Purpose

Reintersect is a collaboration hub for purposeful communication: people talk freely in each circle's group chat, Reintersect structures that chat into conversations with live statuses, teams turn what they agreed into grounded Decisions, and they hand execution to shareable AI agents. "Discuss. Decide. Do." The dashboard (app.reintersect.com) is the primary product surface: a static SvelteKit SPA and installable PWA, also packaged unchanged by the Electron desktop app. The product is pre-launch and waitlist-gated; access is subscription-gated (30-day trial on workspace creation, plans `cartographer`/`cartographer_partner`).

## Positioning

Confirmed arc (user's words, 2026-09-01): **discuss (comms app) → decide (system of record) → do (multiplayer agent harness)**. Each stage feeds the next and future work must preserve the whole progression.

Confirmed 2026-10-09/10: **chat in, record out** ("put your dirtiest self in, get beautiful structure out"). Chat is the only input; conversations are what Reintersect makes from it; every view is a lens on those conversations. Neighbours don't derive this structure: Ando puts agents as members on human-organised Slack, and Slack AI writes per-channel summaries that blend topics. Reintersect untangles interleaved conversations, gives each one a live status, records Decisions, and hands work to agents.

- **Discuss:** each circle is a group chat. People write at chat speed and never pick a place or write a title. In the background Reintersect files messages into conversations (a thread is a conversation; small talk stays in the chat and in memory but never becomes one) and gives each a title, a "where it stands" line and a status. Corrections are one click and never required.
- **Decide:** a conversation's status is the loop made visible: Discussing, Waiting on someone, Agreed, Decided, Doing, Done, Quiet. Agreed is detected in the chat, and each participant privately gets "Make it a decision". Confirming runs the decisions pipeline (gather → extract → compose), which turns the conversation and its messages into a grounded, immutable, versioned Decision with rationale, evidence, option dispositions, owned action items, review triggers, and quoted sources. Decided only ever means a Decision record exists. This makes Reintersect the system of record.
- **Do:** a multiplayer agent harness: agents live inside team context, are shareable to members and circles, run transparently ("no AI black boxes": generated content is always visible and checkable), and act through connections (owned GitHub/Linear providers plus the Composio toolkit catalogue), MCP, and coding workspaces. In circle chat, @Reintersect answers inline, a run posts a live card, and the conversation moves to Doing, then Done.

## Operating Context

Teams already living in chat tools, meetings, and scattered docs; the landing problem framing targets overcommunication and lost context. Circle chat meets them there: a connected Slack or Discord channel mirrors one to one into a chat circle and is structured like any other, so a team can keep talking in Slack and read it structured in Reintersect. Adjacent factual surfaces: public API + TypeScript SDK (`@reintersect/sdk`, published) with a JSX document runtime for submitting living documents; a hosted MCP server (OAuth 2.1, workspace-bound) exposing search and conversation tools; web push notifications and an offline-capable service worker; DMs under People; personal Lists and Drafts.

## Capabilities and Constraints

- Dashboard areas: home feed, Circles (each one a group chat read through Chat, Conversations, Board, Table and Files; a circle switched to conversations only keeps the board), Agents (collaborative conversations), People (directory + DMs), Lists, Drafts, Search ("Search or ask a question…"), Notifications, Settings (personal/workspace/circle/developer incl. connectors, env vars, MCP, API keys, billing, invites).
- Circle chat (behind the `circle-chat` flag; web and desktop first, with the mobile chat screen in a later release while mobile keeps working through conversations): every circle becomes a chat, and an admin can switch any circle to conversations only. Labels arrive within seconds and may be refined within the first minute; a message not yet filed shows nothing, and a failed placement leaves it unfiled with no error. Statuses start on the fixed loop, then Reintersect proposes circle-specific statuses, each pinned to a loop phase, which an admin accepts in one tap and anyone can rename or remove. A person-set status yields to any newer evidence, and the why is always shown. Waiting on is visible to every reader with the message that set it. Notifications: instant for mentions, inline replies and Waiting on you; once per burst for conversations you're in; an unread dot otherwise; loop changes in a digest; per circle, Everything / Conversations I'm in (default) / Mentions only. Reintersect speaks out loud rarely and with citations, in four cases: a message reopens a Decision, the same topic is live elsewhere, a question is unanswered and it knows the answer, or a loop is stuck. A call is a card in the chat, and its summary topics attach to their conversations. Every placement and correction is logged as a training label, and every workspace's chat, DMs, imported Slack and Discord history and Connect content are training data unless an admin opts out (counsel cleared Slack and Discord content, and the ToS covers first-party training); names and ids are pseudonymised, and a deleted message leaves training data while removals such as a deleted chat conversation stay as labels. People are online, idle, on Do not disturb or appearing offline, per workspace, and can set an emoji status that clears itself; Do not disturb turns alerts off while calls still ring unless they turn that off too. Deliberately out of scope: required titles, a separate composer for starting conversations in chat circles, per-message push, and Decided without a Decision record.
- Decisions are immutable versioned revisions rendered as Tiptap documents; "decision" is the canonical noun (never "resolution").
- Coding workspaces (in development on branch `rei-coding-time`, unmerged as of 2026-09-01): agents open sandboxed repositories, read/search/edit files, run commands, commit, and submit draft pull requests.
- Calls (behind the `calls` flag): a conversation can hold one live video call at a time, started instantly or scheduled with invites; guests without an account join from a link once a circle member is present; after the call, each microphone is transcribed and the call gets a cited summary that also feeds memory. Anyone in the call can turn on live captions for themselves, and the organiser or a circle admin can take the call off the record, which pauses transcription for everyone. Deliberately out of scope: video recording, breakout rooms, an app-wide call dock, and an agent in the call.
- Dashboard reads synchronize through Zero; the app is expected to work as an installed PWA with offline navigation.
- Terminology is binding (docs/reference/glossary.mdx): **Workspace** (never "organization" in UI), **Circle** (DB: team), **Member**/**People**, **Conversation** (DB: post; in a chat circle Reintersect makes them from the chat; never "post" in UI), **Message** (a chat message; DB: comment with `teamId`, unfiled while `postId` is null), **Reply** (DB: comment), **Status** (a loop phase, or a circle's own status pinned to one), **Agreed** (what a thread or call agreed) / **Settled** (what memory holds as current) / **Decision** (the versioned record, the only thing drawn with the gavel), **Agent**/**Conversation**, **Connection**/**Connector**, **Integration**, **Toolkit**, **List**, **Draft**. The agent noun is a user preference (`agent`/`clanker`/`meeseeks`): UI copy must interpolate it, not hard-code "agent".

## Brand Commitments

- Name: **Reintersect**. Domains: reintersect.com, app.reintersect.com, api.reintersect.com, desktop.reintersect.com.
- Logos and PWA icon set exist (apps/dashboard/static, docs/logo); fonts in use: Geist Sans (interface), Instrument Serif (accent) per docs/reference/brand.mdx; brand primary `#773AED` family. Recorded as incumbent facts, not a visual directive.
- Product voice (observed, dashboard): plain, calm, second person, short sentences; errors state what failed and offer a retry without apologizing. Marketing voice is punchier ("Discuss. Decide. Do.", "Stop the mess before it happens.").

## Evidence on Hand

- **No real customer testimonials, logos, or case studies.** The landing testimonial section is unmodified template placeholder content (stock avatars, fictitious names) and must not be treated as evidence or reproduced; one anonymized quote ("A founder preparing for scale") is the only plausibly real one. Future work must not fabricate customers, metrics, or press.
- Real supporter logos: Dogpatch Labs and Founders (landing hero).
- Real assets: landing app screenshots (window.png, postExampleDark/Light.png), seeded "Sandbox" workspace with realistic founder-team content (packages/database/seed).
- Landing statistics (90% misaligned, 88% of week communicating, $12,506/employee/year) are marketing claims already published on the landing page; do not extend them.
- Internal product evidence behind circle chat (docs/architecture/circle-chat-brief.mdx, not a published claim): over 90 days customers wrote 228 DMs against 66 conversations; 59% of active external people never started one; the team's own threads have a 51 s median gap; Coso's writers "preferred a continuous chat feed" while its reader loved the structure.

## Product Principles

1. Chat in, record out. People write freely in a group chat; Reintersect structures it into conversations whose statuses are the discuss → decide → do loop, detects what got Agreed, and attaches Decisions, calls and agent runs. Reading stays cheap through derived views (Chat, Conversations, Board, Table, Files), and every surface should move a team toward a recorded Decision or a completed action, not more scrolling.
2. The record outranks the feed: decisions and documents are versioned, grounded, and quotable; never present AI output that can't be traced to its sources. Every machine claim (a title, a status, an Agreed) opens to the messages behind it, and nothing is Decided without a Decision record.
3. Agents are multiplayer and transparent: shared context, per-member credentials, visible work, never a private black box.
4. Fit technology around human interaction: writing is free, and the calm comes on the reading side. Fewer, more purposeful touchpoints: no per-message push, small talk never surfaces in views, and corrections are allowed but never required. Noise reduction is a feature, not a byproduct.
5. Hackable by default: the API, SDK, MCP, and connections are product surface, not afterthoughts.

## Accessibility & Inclusion

Explicitly undecided (confirmed 2026-09-01): no accessibility standard is committed yet. Future work must not invent or claim one; note that several Svelte a11y lint rules are currently downgraded to warnings pending triage.
