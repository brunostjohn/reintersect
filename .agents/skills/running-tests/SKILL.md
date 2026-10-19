---
name: running-tests
description: Run and debug Reintersect Vitest, typecheck, build, and Playwright workflows safely. Use when choosing verification commands, diagnosing local test infrastructure, or handling Zero/E2E startup failures.
---

# Running Tests

Start with the smallest verification that can disprove the change, then expand by package and risk.
Read current `package.json`, `turbo.json`, and Playwright configuration before assuming a command,
service count, port, Node version, or environment requirement.

## Focused verification

Run commands from the repository root unless a package script requires another working directory.

```sh
# One Vitest file
pnpm --filter @reintersect/backend exec vitest run src/path/feature.test.ts

# Package test script, including its configured environment wrapper
pnpm --filter @reintersect/backend test -- src/path/feature.test.ts

# Package typechecks
pnpm --filter @reintersect/backend typecheck
pnpm --filter @reintersect/backend typecheck:ci

# Package build
pnpm --filter @reintersect/sdk build
```

- Prefer the package script when it supplies Infisical, environment variables, code generation, or
  framework setup.
- Direct `vitest run` is appropriate only when the test uses self-contained fixture layers and does
  not need the package's environment wrapper.
- Run both development and CI typecheck variants when they use different compilers or framework
  checkers.
- Use `@effect/vitest` for Effect programs and fixture layers instead of live services.
- Use `it.live` or `it.scopedLive` for any test whose subject sleeps or polls. `it.effect` and
  `it.scoped` run on the Effect `TestClock`, so `Effect.sleep`, `Schedule.spaced`, and every
  retry or repeat schedule stay frozen unless the test advances the clock itself. The symptom is a
  bare `Test timed out in 5000ms` that names no cause, which reads like a hung subject rather than
  a stopped clock. Advance `TestClock` deliberately when the schedule is what you are asserting;
  switch to the live variant when real elapsed time is a prerequisite, and give it an explicit
  timeout longer than the ladder it exercises.

For code changes, inspect `pnpm test:changed --list` and `pnpm typecheck:changed --list` before
execution. Selection includes committed, staged, unstaged, and untracked changes relative to the
merge-base with `origin/dev`, plus affected consumers. Run the affected commands when selection
is focused; a conservative full fallback does not require a full local run.

Choose local checks by the behavior and contracts changed. Prefer focused regression/smoke tests,
owning-package typechecks, and representative callers or integration boundaries. Cover every part
of the change. Documentation-only changes need content and diff checks, not runtime tests.

When a minor manifest, lockfile, or configuration edit selects large suites or most of the
workspace, inspect dependency versions, configuration effects, and affected interfaces before
choosing a bounded local set. A test-only dependency addition can justify the owning tests and
typecheck without running every consumer suite. Shared runtime, schema, public contract, and
authorization changes need meaningful consumer coverage even when their diffs are small.
Investigate unresolved inputs rather than assuming the fallback is harmless.

Leave broad coverage to CI and verify its configured jobs cover the deferred checks. Run broad
local tests, typechecks, or builds only when explicitly requested or when a concrete coverage gap
cannot be covered by focused checks or CI; explain why first. Do not invent partial temporary
tsconfigs to hide consumer errors or rerun passing checks without a relevant change or failure.
Report the local scope and results, why any broad selection was narrowed, and what remains for CI.
CI is pending until its result is observed; local smoke success does not establish full validation
or authorize merging. Run service-backed suites through `pnpm stack exec --`, including focused ones.

The pinned `tsgo` launcher defaults to one checker, including Svelte's compiler child. Use the
package scripts or pinned `pnpm exec tsgo`; do not bypass the launcher with a platform binary or
increase checker counts for routine validation. Wait for an active check rather than starting a
duplicate. Affected test suites and local affected typechecks run packages sequentially, but
independent chats can still overlap.

Tests that open a local application or stateful service must use the worktree stack. Inspect
`pnpm stack status --json`, reuse matching state, and run service-backed setup or diagnostics
through `pnpm stack exec -- <command>`. Do not start package dev scripts, fixed-port services, or
an independent Compose project for validation.

On macOS, Testcontainers may fail to discover OrbStack even when both OrbStack and the active Docker
context are healthy. Inspect `docker context show` and its endpoint with `docker context inspect`.
Retry the stack-backed command with that endpoint assigned to `DOCKER_HOST`; do not classify the
first `Could not find a working container runtime strategy` result as a skipped test.

## Playwright

Use the controller's isolated E2E namespace and the dashboard's exact project names:

```sh
pnpm stack e2e apps/dashboard/e2e/authenticated/feature.spec.ts \
  --project="authenticated chromium"
```

Append Playwright args directly after the script name with no `--` separator. pnpm forwards a
literal `--` into the script's command line, and Playwright then parses every flag after it as
a positional file filter — silently running the whole file across all projects with no
repeat/grep/reporter applied. `pnpm exec infisical run ... -- playwright` also fails: the
pinned infisical cannot exec binaries resolved from a relative PATH entry.

Auth setup and local development both sign in to seeded accounts with OTP `111111`. See
`docs/reference/test-accounts.mdx` for the seeded emails; it is the source of truth. These are
internal development identifiers, not secrets.

Authenticated specs use `test`, which creates one small workspace with distinct actors per worker
and obtains each storage state through Better Auth's normal OTP API. Use `workspaceActors` instead
of hard-coded seeded names, emails, or member IDs. Do not repeat the UI login flow in every test.
Use `seededTest` only for an assertion about the static seed corpus itself; `isolatedTest` is for a
new target-route journey that should skip loading the home sidebar. Direct setup helpers return an
idempotent cleanup function; retain it at the resource's owning scope, and rely on a deleted circle
or post only for children known to cascade with it.

Choose setup by the production boundary the test must prove:

- Use direct database helpers when Postgres and Zero visibility are sufficient prerequisites.
- Do not use a direct circle or post write for a search or mention assertion that depends on
  Meilisearch. Direct writes do not enqueue production indexing jobs and may omit indexed relation
  metadata. Create the searchable resource through the UI and Zero mutation path and wait for its
  indexed result, or use an explicitly seeded and indexed document.
- Do not use a direct workspace write when the behavior depends on Better Auth organization hooks.
  Create it through the Better Auth organization API so hook-owned Stripe customer, trial, and
  default-circle state is real. Use
  `createTestWorkspace({ provisioning: { session, type: "better-auth" } })`; the session handle
  owns active-organization selection.

Before running:

1. Inspect `apps/dashboard/playwright.config.ts` and its setup/teardown files.
2. Resolve the exact spec and project; do not launch the entire suite for one behavior.
3. Treat the stack-managed E2E database reset, seed, and ephemeral container lifecycle as
   safe, pre-authorized test prerequisites. Do not request approval before invoking them.
4. Check whether the relevant workspace packages need building based on their current exports and
   the Playwright frontend build, rather than following a hard-coded package list.

Do not bake a local Homebrew, nvm, or native-module path into commands. Use the repository-pinned
toolchain and inspect `node --version`, `pnpm --version`, and package-manager resolution when the
environment is suspect.

## Diagnose before resetting

Use read-only evidence first:

- inspect the first failing server and its complete output;
- inspect the active Playwright configuration and package scripts;
- inspect `pnpm stack status --json` and `pnpm stack urls --json`;
- use `pnpm stack tail` for host watchers and `pnpm stack logs` for containers;
- inspect the Zero replica path and current database/container state;
- regenerate or build the owning contract package before downstream tests/typechecks consume its
  `dist`; do not patch consumers around stale generated output;
- reproduce with one test and one browser.

Common symptoms such as a Zero schema-version error, an occupied health port, native module ABI
mismatch, or behavior from stale output have different causes. Do not collapse them into “reset
everything.”

## Destructive recovery policy

Never make database resets, volume deletion, process killing, cache removal, or native dependency
rebuilds a default prerequisite.

This policy does not apply to the reset, seed, startup, or teardown performed by `pnpm stack e2e`
against its dedicated ephemeral E2E namespace. Those resources exist to be recreated for test runs
and are always safe to reset without separate approval.

If evidence identifies one of those actions as necessary:

- resolve the exact container project, volume, process, port, replica file, or generated directory;
- explain what will be lost and whether it is recoverable;
- obtain approval when the command is destructive or triggers Prisma's destructive-action guard;
- perform the narrowest recovery action;
- rerun the smallest reproducer before escalating.

Do not use broad `rm`, wildcard process kills, or commands aimed at a workspace root/home directory.
Do not run direct Compose teardown, guess ports, or stop global Portless while diagnosing tests.
Do not install or rebuild native packages with unpinned `npx` commands; use the workspace package
manager and pinned dependency when a rebuild is actually required.

## Assertion guidance

- Assert user-visible behavior or durable state, not internal timing.
- Prefer existing E2E fixtures and their cleanup functions.
- Use unique identifiers for resources created by parallel tests.
- Never use arbitrary sleeps; wait on the relevant UI, URL, job, or durable state.
- Prefer direct target navigation after direct fixture setup. Use a direct resource handle's
  `navigateTo({ page })`, or a circle's `navigateToSettings({ page, section })`; these wait for the
  target resource itself and do not require a sidebar round-trip merely to warm Zero.
- Keep optimistic UI assertions immediate. Every mutation journey must then prove completion in
  one of two ways: call `awaitServerMutations(page)` and verify durable database state, or observe
  the change through a second actor. Settle an in-flight mutation before a full page navigation,
  because a non-SPA load can discard its request. Do not make ordinary UI assertions wait for
  server settlement or combine the mutation barrier with a second-actor observation.
- Fixture teardown may settle an outstanding mutation before closing an actor page and deleting its
  resources. This prevents cleanup races; it is not completion evidence for a test.
- For intentionally debounced forms, poll the expected durable database state after the input that
  schedules the save. This proves the server mutation started and committed without depending on a
  transient saving indicator. TanStack or direct HTTP mutations need their own stable response or
  visible completion boundary.
- The dashboard service worker can obscure raw request observation. Prefer the established fixture
  helpers or visible state when the network event is not a stable assertion boundary.
- Avoid clipboard-content assertions in headless browsers; assert resulting UI or durable state.
- Open tooltips by re-hovering the trigger inside `expect(async () => {...}).toPass()`, with a
  `mouse.move(0, 0)` first so every attempt is a real movement. Playwright emits exactly one
  pointermove per hover, and bits-ui drops trigger pointermoves inside the ~300ms
  pointer-in-transit window after another tooltip closes, so a single `hover()` can be
  swallowed. A bare `focus()` does not work either: the shared provider's
  `ignoreNonKeyboardFocus` requires `:focus-visible`, which programmatic focus after mouse
  input does not get (press a key first to set keyboard modality if focus is unavoidable).
  If a re-hover loop never converges, suspect the patched bits-ui `isPointerInTransit`
  clear-propagation fix regressed (see `patches/bits-ui.patch`).
- Keep selectors in the repository priority order: test ID, Svelte locator, ARIA role,
  label/placeholder, then CSS.
- When production behavior is registered through an RPC group or layer, acquire and invoke that
  registered handler in tests. Do not export a parallel implementation solely for unit-test
  convenience.
- A logged service-worker `push` event proves transport reached the browser. Continue testing
  payload parsing, `showNotification`, permission, secure context, and visible behavior rather than
  relabeling the failure as delivery.

## Report results honestly

State the exact commands and whether they passed, failed, timed out, or were not run. Separate code
failures from environment/setup failures and include the first actionable error. Never claim the
full suite passed after only a focused test.

Compare diagnostics with the files and contracts actually changed. A failure in an unrelated
pre-existing file is not a regression in the current change. A validation failure does not
authorize changes to user-authored PWA configuration, environment values, deployment behavior,
framework-generated types, registration, or package-manager state.
