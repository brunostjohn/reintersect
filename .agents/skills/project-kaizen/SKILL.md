---
name: project-kaizen
description: Project Kaizen slowly crawls a dev-branch Reintersect worktree for material performance, test-quality, simplification, and architecture opportunities, then creates handoff-ready Linear issues in the Kaizen team. Use when asked to run Project Kaizen, run a codebase crawl, find performance issues, identify flaky/missing/invalid tests, extract meaningful functions, or surface user-impacting architecture improvements.
---

# Project Kaizen

## Mission

Project Kaizen is the pseudo-ironic continuous-improvement crawler for Reintersect. Crawl the repo
incrementally from a dedicated `dev`-branch worktree and create Linear issues only for findings that
are concrete, actionable, and likely to produce material user or operator impact. Do not create local
issue Markdown files. Local Markdown is only for run memory in `docs/project-kaizen-runs/`.

## Operating Rules

- Work slowly: inspect one area or theme per run rather than scanning the whole repo shallowly.
- Work from an isolated worktree based on `dev`, not the user's active checkout.
- Treat `dev` as the source of truth. Refresh the worktree from `origin/dev` before each crawl unless the user says not to.
- Prefer evidence over opinion: every issue needs affected files, code snippets, reasoning, and a proposed fix.
- Read the relevant repo documentation before passing a finding up the chain. For any finding touching Zero queries/mutators, read `docs/architecture/zero.mdx`; for Effect services/errors/layers, `docs/packages/effect.mdx`; for background jobs, notifications, Retool RPC, etc., the corresponding `docs/` page. If the docs explain why the "obvious" cost model doesn't apply (caching, ref-counting, IVM, idempotency, etc.), update the finding's framing or drop it before filing. If the docs are silent or wrong, update them in the same PR as the finding.
- Raise fewer, better tickets: skip style-only cleanup, theoretical abstractions, and changes with unclear impact.
- Reduce complexity where possible: prefer deletions, consolidation, smaller APIs, and simpler data flow over new frameworks.
- Do not edit production code during a crawl unless the user explicitly asks for implementation. Documentation updates that correct or extend `docs/` to support a filed finding are allowed and encouraged.
- Use Linear MCP for issues. If Linear MCP or the Kaizen team is unavailable, stop and report the blocker; do not fall back to issue Markdown.
- Set priority only with Linear's native `priority` field. Do not restate priority in the issue body.
- Use Linear labels as the primary grouping mechanism: at least one finding-type label and at least one code-area label.
- Do not prefix titles with bracketed areas like `[Backend::Queries]`; labels carry area grouping.
- Link affected code with GitHub `dev` permalinks: `https://github.com/reintersect/reintersect/blob/dev/<path>#L<start>-L<end>`.

## Run Setup

1. Create or reuse a dedicated worktree for Project Kaizen, based on `dev`. Suggested path: `../reintersect-project-kaizen`.
2. In that worktree, make sure the checked-out branch tracks `origin/dev` or a fresh local branch created from `origin/dev`.
3. When evidence requires local applications or services, load `dev-stacks`, inspect and reuse the
   dedicated worktree's stack, and leave it running. Use `pnpm stack e2e` for self-cleaning browser
   evidence rather than sharing another worktree's services.
4. Read recent run memory in `docs/project-kaizen-runs/` to avoid repeated scans and duplicate findings.
5. Pick a narrow frontier, such as `apps/backend/src/queries`, one Svelte route, one mutation family, background jobs, database access, or E2E tests.
6. Use repo-aware skills when relevant: Zero queries/mutations, Svelte 5, background jobs, notifications, Retool RPC, Effect, Playwright, or Turborepo.
7. Read the relevant `docs/` page for the frontier before forming hypotheses. The architecture and recipe pages frequently explain *why* something that looks suspect isn't, and the package pages document non-obvious cost models (Zero ref-counting + IndexedDB + IVM, Effect layer composition, BullMQ idempotency keys, etc).
8. Build a short todo list with worktree verification, docs read, chosen frontier, evidence collection, Linear dedupe, issue creation, run-memory update, and any required docs updates.

## What To Look For

- Performance: unbounded queries, missing pagination, avoidable N+1 reads, inefficient Zero `whereExists`, missing scalar subqueries where safe, repeated work in render paths, excessive payloads, blocking background work, weak caching, slow test setup, or expensive build paths.
- Tests: missing coverage for critical paths, flaky waits, invalid assertions, implementation-coupled tests, tests that pass while behavior is broken, stale fixtures, and expensive suites that can be scoped down.
- Extractable functions that matter: duplicated logic where extraction removes real bugs, duplicated auth/query predicates, repeated validation, repeated async/error handling, or copy-pasted test setup. Do not propose extraction for mere neatness.
- Architecture: changes that materially improve user-facing latency, throughput, reliability, maintainability of critical flows, or agent handoff quality. Prefer small architectural moves with clear migration steps.

## Evidence Standard

For each candidate finding, collect:

- File paths with line numbers and GitHub `dev` permalinks.
- A short code snippet of the affected code.
- The failure mode or cost, including when users/operators feel it.
- A concrete suggested fix, with replacement snippet or pseudocode when useful.
- Expected impact in measurable terms, such as lower p99 query time, fewer database reads, faster page load, lower bundle size, fewer flaky CI failures, faster local feedback loop, or higher background-job throughput.
- Tests to add, update, or delete.

## Label Taxonomy

Every Kaizen issue must have labels from two families:

- Finding type: what kind of improvement this is.
- Code area: where the work lives.

Do not use a `project-kaizen` label. The `Kaizen` team already implies the source.

Finding-type labels:

- `performance` — latency, throughput, unbounded work, expensive queries, slow render paths, or build/test performance.
- `tests` — missing coverage, flaky tests, invalid assertions, brittle tests, or expensive test suites.
- `simplification` — dead code, duplicated logic, unnecessary indirection, or simpler data flow.
- `architecture` — structural boundaries, cross-cutting design, maintainability of critical flows, or agent handoff quality.
- `reliability` — error handling, retries, idempotency, race conditions, background job safety, or operational robustness.
- `data-integrity` — migrations, schema constraints, destructive updates, unsafe data assumptions, or persistent data safety.
- `security` — auth, authorization, sensitive data exposure, input validation, or public endpoint risk.
- `docs` — documentation drift, missing architecture notes, stale onboarding guidance, or docs that should change with a finding.
- `frontend-quality` — UI polish, responsiveness, accessibility-adjacent UX, interaction quality, or frontend product feel.

Code-area labels:

- `backend` — `apps/backend` or backend API/runtime code.
- `dashboard` — the SvelteKit dashboard app.
- `mobile` — the Expo React Native mobile app.
- `desktop` — the Electron desktop app.
- `mcp` — MCP tools, resources, prompts, widgets, or server code.
- `background-jobs` — BullMQ background worker code or job scheduling.
- `database` — Prisma schema, migrations, database access, or persisted data behavior.
- `zero` — Zero queries, mutators, helpers, schema, or sync behavior.
- `effect` — Effect services, layers, errors, runtime, or Effect integrations.
- `notifications` — notification delivery, digests, notification data flow, or notification UX.
- `retool` — Retool RPCs or internal admin tooling.
- `ui` — shared UI components, design system code, or reusable frontend primitives.
- `tooling` — Turbo, Biome, package exports, build/typecheck/test workflow, dependency hygiene, or repo tooling.

Examples:

- Slow/unbounded Zero query: `performance`, `zero`, `backend`.
- Flaky Playwright test: `tests`, `dashboard`.
- Background job retry/idempotency issue: `reliability`, `background-jobs`.
- Unsafe migration/backfill: `data-integrity`, `database`.
- Auth/authz gap: `security`, `backend`.
- Stale Zero architecture docs: `docs`, `zero`.
- Dashboard interaction polish: `frontend-quality`, `dashboard`, `ui`.

## Priority Rubric

Use Linear's native priority values (numeric value in parentheses for the MCP `priority` field):

- **Urgent (1)** — active production breakage, data loss, security exposure, or severe performance incident.
- **High (2)** — materially affects common user flows, p95/p99 latency, throughput, reliability, or frequent CI failures.
- **Medium (3)** — meaningful improvement to important but narrower flows, maintainability of critical code, or recurring agent/human mistakes.
- **Low (4)** — useful cleanup with bounded impact, dead code, footguns that haven't burned anyone yet, or minor maintainability wins. **Always file Low items as Linear issues**, not run memory — Kaizen tickets are the durable record. Run memory is for what was inspected, not what's actionable.

Do not invent your own priority scale. Map every finding to one of the four Linear values above and pass the numeric value to `mcp__linear__save_issue.priority`.

## Linear Workflow

1. Use Linear MCP to find the team named `Kaizen`. Confirm the issue will be created in that team.
2. Search existing Linear issues for the same file path, title keywords, and a stable finding fingerprint before creating a new issue.
3. Create one Linear issue per actionable finding, including Low-priority cleanup items. Apply at least one finding-type label and at least one code-area label from the label taxonomy.
4. Pass the Linear priority as the numeric value: `priority: 1` (Urgent), `2` (High), `3` (Medium), or `4` (Low). Do not invent another priority scale; the Linear MCP expects the numeric scale.
5. Do not include a `## Priority` section, `Priority:` line, or alternate priority-scale text in the issue body.
6. Do not prefix the title with an area; use labels for grouping. Do not include `Area/group:` in the issue body.
7. If a related issue exists, add the new evidence as a comment instead of creating a duplicate.
8. Include the run-memory file path in the Linear issue body.

## Link Policy

- Default to GitHub links that target `dev`, because Kaizen runs against `origin/dev`.
- Format affected code bullets as Markdown links: [`path/to/file.ts:12-34`](https://github.com/reintersect/reintersect/blob/dev/path/to/file.ts#L12-L34).
- Include a short snippet after the link so the ticket remains useful if the linked lines drift.

## Linear Issue Template

Use this structure in the Linear issue description:

```markdown
## Summary
[One-paragraph description of the problem and why it matters.]

## Material Impact
[Expected measurable improvement or avoided cost. Be specific: lower p99 query time, fewer rows scanned, fewer DB reads, faster page load, smaller bundle, fewer flaky CI runs, faster local feedback, higher job throughput, correct analytics, restored notifications, or reduced operational risk.]

## Affected Code
- [`path/to/file.ts:12-34`](https://github.com/reintersect/reintersect/blob/dev/path/to/file.ts#L12-L34)

```ts
[short affected snippet]
```

## Problem
[Explain the failure mode, performance cost, flakiness, invalid test, or complexity risk.]

## Proposed Fix
[Concrete implementation approach. Include replacement snippet or pseudocode if useful.]

## Tests / Verification
- [Specific tests to add/update/remove]
- [Benchmarks, traces, profile, or manual checks when applicable]

## Acceptance Criteria
- [Observable done condition]
- [Expected impact is verified or safely instrumented]

## Handoff Context
[Any dependencies, rollout notes, risks, related code links, and why this belongs to the title area prefix.]

Run memory: `docs/project-kaizen-runs/YYYY-MM-DD-<frontier>.md`
```

## Run Memory Template

Create or update `docs/project-kaizen-runs/YYYY-MM-DD-<frontier>.md` with:

```markdown
# Project Kaizen Run: [frontier]

Date: YYYY-MM-DD
Operator: Codex
Linear team: Kaizen
Target branch: dev
Worktree: [absolute or relative path]

## Scope
- [Files/directories/themes inspected]

## Docs Consulted
- [docs/architecture/zero.mdx, etc — list every page that informed a finding or a rejection]

## Linear Issues Created Or Updated
- [ABC-123] [title] - [Urgent/High/Medium/Low] - [impact]

## Candidates Rejected
- [Finding] - rejected because [contradicted by docs / not material / duplicate / insufficient evidence]

## Docs Updated
- [Pages updated to support filed findings or correct stale cost models]

## Next Frontier
- [Specific next area to inspect and why]

## Notes For Future Runs
- [Non-obvious repo knowledge discovered during the crawl]
```

## Completion Response

End with a concise report listing:

- Frontier inspected.
- Linear issues created or updated.
- Run-memory file written.
- High-value candidates intentionally not raised.
- Suggested next frontier.
