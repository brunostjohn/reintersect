---
description: Run Project Kaizen: slowly crawl a dev-branch Reintersect worktree for material performance, test, simplification, and architecture issues, then create Linear issues in the Kaizen team.
argument-hint: [optional area/theme, e.g. backend queries, dashboard routes, flaky tests]
---

Use the `project-kaizen` skill.

Goal: slowly crawl a dedicated Reintersect worktree based on the `dev` branch for material
improvements and create handoff-ready Linear issues in the Kaizen team using the Linear MCP. Use local
Markdown only for run memory under `docs/project-kaizen-runs/`; do not create local Markdown issue
tickets.

Optional focus from user: `$ARGUMENTS`

## Instructions

1. Create or reuse a dedicated worktree for Project Kaizen, based on `dev`. Suggested path: `../reintersect-project-kaizen`.
2. Refresh that worktree from `origin/dev` unless the user explicitly says not to. Do not run the crawl against the user's active checkout.
3. Start by reading recent files in `docs/project-kaizen-runs/` if present.
4. Choose one narrow frontier. If `$ARGUMENTS` is provided, use it as the frontier unless it is too broad; then narrow it and state the chosen slice.
5. Inspect the code with enough depth to find high-confidence opportunities in these categories:
   - performance issues that could affect p95/p99 latency, throughput, page load, bundle size, job runtime, database load, or test/build time;
   - extractable functions or consolidations that remove meaningful duplication or reduce bug surface;
   - missing, flaky, invalid, or low-value tests;
   - small architectural changes that materially improve users' experience or operators' ability to ship safely.
6. For each candidate, collect concrete evidence: files, line references, affected snippets, failure mode, proposed fix, expected measurable impact, and tests/verification.
7. Deduplicate against Linear before creating anything. Search by file path, title keywords, and the finding's core failure mode.
8. Create or update Linear issues in the Kaizen team only. If the Linear MCP or Kaizen team is unavailable, stop and report the blocker.
9. Write run memory to `docs/project-kaizen-runs/YYYY-MM-DD-<frontier>.md` with scope, target branch, worktree path, issues created/updated, rejected candidates, next frontier, and notes for future runs.
10. Do not modify product code. This command is for discovery and issue creation unless the user explicitly asks for fixes.

## Quality Bar

Only raise an issue if another agent could fix it after human review without rediscovering the entire context. The issue must include:

- Native Linear priority set via the `priority` field only. Do not restate priority in the body.
- Area as a stable title prefix, such as `[Backend::Mutators]`, `[Backend::Queries]`, `[Backend::HTTP]`, `[Backend::Jobs]`, `[Dashboard::Routes]`, `[Dashboard::Zero]`, `[Tests::E2E]`, `[Tests::Unit]`, `[Database]`, or `[Tooling]`.
- A `## Material Impact` body section with lower p99 query time, higher throughput, faster page load, smaller bundle, fewer flaky CI runs, faster local feedback, correct analytics, restored notifications, less operational risk, or similar.
- Affected code: GitHub `dev` permalinks, file paths, line numbers, and short snippets.
- Suggested fix: implementation approach and replacement snippet or pseudocode when useful.
- Tests/verification: what to add, update, remove, benchmark, trace, or manually verify.
- Acceptance criteria: concrete done conditions.

Do not include a `## Priority` section or `Area/group:` line in the issue body.

## Output

End with:

- Frontier inspected.
- Linear issues created or updated.
- Run-memory file written.
- Candidates rejected and why.
- Recommended next frontier.
