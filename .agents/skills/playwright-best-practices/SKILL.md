---
name: playwright-best-practices
description: Reintersect Playwright test design, debugging, and flake prevention. Use when writing or reviewing browser tests, locators, fixtures, authentication flows, service-worker coverage, mobile behavior, visual checks, or Playwright CI configuration. Pair with running-tests and dev-stacks for execution.
license: MIT
metadata:
  author: currents.dev
  version: "1.1"
---

# Playwright Best Practices

Use the repository's established fixtures, projects, seeded accounts, and application semantics.
Inspect adjacent tests before choosing selectors, setup, or data ownership.

## Required runtime boundary

Load `running-tests` and `dev-stacks` before executing Playwright. Run every Playwright command
through the worktree controller:

```sh
pnpm stack status --json
pnpm stack e2e <test-or-playwright-arguments>
```

Pass Playwright arguments directly, without an extra `--`. Do not use `npx playwright`, direct
`playwright test`, fixed ports, independent Compose projects, package dev servers, or manual E2E
teardown. Generic infrastructure commands in bundled references are illustrative only.

## Core rules

- Test user-visible behavior and durable domain outcomes, not implementation details.
- Prefer accessible role, label, and visible-name locators. Use test IDs only when the UI has no
  stable semantic locator.
- Use Playwright's locator actions and web-first assertions. Do not add arbitrary sleeps.
- Keep tests isolated. Seed or create the minimum owned data and avoid depending on execution order.
- Reuse established authentication and fixture layers. Do not copy login flows into each test.
- Preserve exact product copy and interaction semantics when assertions intentionally cover them.
- Diagnose the first failing boundary before weakening assertions, increasing timeouts, or adding
  retries.
- Treat repeated execution as supporting evidence, not proof that a race is fixed.

## Reference router

Open only the references needed for the current task.

| Need | Read |
| --- | --- |
| Test structure, fixtures, data, and projects | `core/test-suite-structure.md`, `core/fixtures-hooks.md`, `core/test-data.md`, `core/projects-dependencies.md` |
| Locators, waits, and assertions | `core/locators.md`, `core/assertions-waiting.md` |
| Page objects versus fixtures | `architecture/pom-vs-fixtures.md`, `architecture/test-architecture.md` |
| Authentication or multi-user flows | `advanced/authentication.md`, `advanced/authentication-flows.md`, `advanced/multi-user.md` |
| Flakes, timeouts, traces, or console failures | `debugging/flaky-tests.md`, `debugging/debugging.md`, `debugging/console-errors.md` |
| Network and third-party boundaries | `architecture/when-to-mock.md`, `advanced/network-advanced.md`, `advanced/third-party.md` |
| Mobile, multiple pages, or browser permissions | `advanced/mobile-testing.md`, `advanced/multi-context.md`, `browser-apis/browser-apis.md` |
| Service workers, WebSockets, or iframes | `browser-apis/service-workers.md`, `browser-apis/websockets.md`, `browser-apis/iframes.md` |
| Accessibility, visual, forms, or files | `testing-patterns/accessibility.md`, `testing-patterns/visual-regression.md`, `testing-patterns/forms-validation.md`, `testing-patterns/file-upload-download.md` |
| Tags, annotations, and reporting | `core/test-tags.md`, `core/annotations.md`, `infrastructure-ci-cd/reporting.md` |
| CI, sharding, and performance | `infrastructure-ci-cd/ci-cd.md`, `infrastructure-ci-cd/github-actions.md`, `infrastructure-ci-cd/parallel-sharding.md`, `infrastructure-ci-cd/performance.md` |
| Electron or extension tests | `testing-patterns/electron.md`, `testing-patterns/browser-extensions.md` |

Ignore framework-specific references unless the application under test actually uses that
framework. Reintersect dashboard work uses Svelte, so React, Angular, Vue, and Next.js guidance is
not a default.

## Validation loop

1. Run the narrowest relevant spec and project through `pnpm stack e2e`.
2. Read the first error, trace, screenshot, console output, and service logs needed to identify the
   failed boundary.
3. Fix the product or test at that boundary without weakening the intended assertion.
4. Rerun the focused test.
5. Widen to the owning Playwright group in proportion to risk.
6. For a suspected flake, pass supported repeat arguments through `pnpm stack e2e` and report the
   exact count and result.

Leave reusable stacks running unless the user requests teardown. Report commands, projects,
results, and skipped coverage exactly.
