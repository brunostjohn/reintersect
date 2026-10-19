# AGENTS.md

## Project overview

Reintersect is a pnpm monorepo orchestrated by Turborepo. Use the pnpm version pinned in
the root `package.json` `packageManager` field. The backend and workers run on Bun with
Effect; web applications use Svelte 5 and SvelteKit; Biome formats and lints the workspace.

## Start here

- Read this file, then any nearer `AGENTS.md` and the skill matching the task.
- Inspect the current implementation before choosing paths, symbols, schemas, or commands.
- Treat observed runtime behavior, logs, and successfully reached boundaries as evidence. Reconcile
  hypotheses with that evidence instead of repeating a generic platform explanation after a later
  stage has already been observed.
- Preserve user changes and avoid editing unrelated dirty files.
- Prefer the smallest coherent change that solves the requested problem.
- Prefer Luna subagents with xhigh reasoning for minor, isolated implementation tasks when agent
  capacity and disjoint file ownership make parallel work safe.
- Run narrow validation first, then widen it in proportion to risk.
- Before starting local applications, stateful services, tunnels, or Playwright, load the
  `dev-stacks` skill and use `pnpm stack`; never invent ports or run an independent Compose setup.
- Never use `--ignore-scripts` for package-manager installs or related commands.

## Skills are authoritative for specialized work

Load the relevant `.agents/skills/<name>/SKILL.md` before acting. Important routes include:

| Work | Skill |
| --- | --- |
| Local applications, stateful services, URLs, logs, service-backed commands, and E2E infrastructure | `dev-stacks` |
| Effect services, layers, errors, and tests | `effect-best-practices` |
| Public API, JSX, SDK, customer handlers, and API keys | `reintersect-api-sdk` |
| Apps platform: installs, deliveries, reach, app blocks, hosted runtime, deploys, agent app tools | `reintersect-apps` |
| Zero query, mutation, frontend, or scalar work | `zero-queries`, `zero-mutations`, `zero-frontend`, `zero-scalar-check` |
| Virtualized list surfaces, prefetches, skeletons, or row interactivity | `zero-frontend` |
| Svelte files | `svelte-code-writer` and `svelte5-best-practices` |
| Blank-line rhythm in any source file | `whitespace-rhythm` |
| User-visible copy, the message catalog, ICU plurals, and the copy audit | `app-copy` |
| BullMQ jobs | `background-jobs` |
| AI eval CLI, prompts, models, judges, corpora, tool calls, system prompts, and Decisions evaluations | `ai-evals` |
| User-observable outcomes and product analytics | `product-analytics` |
| In-app notification creation and digests | `notifications` |
| Web Push, browser notifications, service-worker clicks, VAPID, dismissal, or Zero wake-up | `web-push` |
| Better Auth | `better-auth-best-practices` and the matching auth skill |
| Tests and Playwright | `running-tests`, `playwright-best-practices` |
| Documentation | `mintlify` |
| Library builds | `tsdown` |
| Strict maintainability review | `thermo-nuclear-code-quality-review` |
| Maintainability gardening and pre-stack cleanup | `bonsai-pruning` |
| Shaping new dashboard UI and polishing changes to existing UI | `impeccable` |
| Creating or splitting PRs, dev merges, prod deploys, pushing dev to main | `pr-flow` |

Treat the current code and package manifests as the source of truth when instructions drift.
Report stale instructions; update them only when the task scope includes them.

## Engineering rules

### Comments

- Do not add prose code comments without explicit user approval for that change. Express non-obvious
  constraints in naming, types, structure, `docs/`, or the relevant skill.
- Machine directives such as `biome-ignore`, `svelte-ignore`, `@ts-expect-error`, and
  `@vitest-environment` remain allowed when required.

### Product copy

- All product copy (labels, toasts, aria text, page titles, placeholders) lives in
  `packages/copy/messages/en/<area>.json` and is referenced with `m.<key>()` from
  `@reintersect/copy/messages`; never hardcode English in components or helpers. Plurals are ICU
  messages. Load `app-copy` for the conventions; `pnpm lint:copy` fails CI on any literal.

### Product analytics

- Any implementation that creates or materially changes a user-observable outcome must identify
  and add or update its product analytics events. Load `product-analytics` before choosing event
  ownership, names, properties, or capture boundaries.
- Capture success at the authoritative committed boundary and meaningful terminal failure only
  when it informs a product decision. Do not duplicate one outcome across browser and server.
- Pure refactors and invisible infrastructure changes do not require new product events. When a
  user-facing change intentionally has no event, state why in the implementation handoff.

### TypeScript and structure

- Use strict TypeScript, named exports, and `node:` imports for Node built-ins.
- A relative import may contain exactly one segment after `./`, such as `./types.ts` or
  `./directory` (its index). Never use `../anything` or deep paths such as
  `./directory/types.ts`; use the owning package export or a `#` subpath import instead.
- Library packages consumed by other workspace packages use the package.json `imports` field
  for internal absolute imports (`#services/index`, `#lib/utils.js` in Svelte packages), never
  tsconfig `paths`: paths do not compose across packages, and every workspace package is
  consumed as source. Targets require extensions (`"#*": "./src/*.ts"`), so directory indexes
  are written `#dir/index`; Metro-consumed packages (tiptap, ui-react-native) write the real
  extension in the specifier itself. App-internal aliases (`@/*`) may keep tsconfig paths.
- Do not use enums, default exports outside established tooling exceptions, nested ternaries,
  inferrable annotations, or floating Promises.
- Prefer interfaces for object shapes and type aliases for unions, intersections, mapped types,
  primitives, and utility-composed types.
- Use `const`. Do not use `let` or `var` outside Svelte state and bindable declarations.
- Name exported primitive and `Duration` constants in `SCREAMING_SNAKE_CASE`.
- Prefer immutable transformations and Effect collection primitives. Use `Array.ensure` for
  one-or-many normalization and Schema for untrusted shapes; do not build `typeof` or
  `Array.isArray` ternaries when a canonical Effect primitive expresses the operation.
- Put shared and service types in the nearest `types.ts`. A function-specific `Options` type may
  live immediately above a non-service function.
- Functions with three or more inputs take a named `Options` object.
- Let TypeScript infer function return types. Add one only when inference fails or a specific
  public boundary requires it; prefer restructuring the implementation over casts that force the
  desired type.
- Keep production files near 200 lines. More than 400 lines is a decomposition gate except for
  generated files, tests, and cohesive static HTTP resource or Zero mutator modules.
- Split by responsibility, not line count. Readable long queries and cohesive resource operations
  may stay together; mixed domain logic, utilities, and deeply nested control flow may not.
- Keep abstractions static and searchable. Avoid generated handler registration and dynamic
  indirection where ordinary declarations express the same behavior.
- Keep one-use logic at its owning declaration. Do not introduce curry-only decoder aliases,
  one-to-one handler wrappers, test-only implementation exports, pass-through executors, or IIFEs
  merely to name one expression. Extract code only for reuse or a cohesive, independently testable
  boundary that materially removes complexity.
- Do not hand-declare framework-generated ambient modules or types, such as SvelteKit's
  `$env/static/public`. Fix the owning environment or generation workflow instead.

### Effect-first code

- Model application logic as Effect. Promise code belongs only at a genuine third-party adapter
  or a customer-facing async wrapper; convert to Effect at that boundary.
- Acquire services inside the Effect that owns the operation and keep acquisition first. Define
  `Effect.Service` construction, dependencies, and accessors inline at the class declaration.
- Use Effect and Effect Platform services for platform IO and ambient capabilities:
  `FileSystem.FileSystem`, `Clock`, `Config`, and the appropriate network or persistence service.
  Scope resources with cleanup rather than bypassing these services with ambient APIs.
- Handle expected failures with `catchTag` or `catchTags`. Avoid broad `catchAll` or `mapError`
  when the error channel contains distinct semantic cases.
- Use `Option.fromNullable` for nullable database results, then handle absence through Effect's
  tagged failure operators. Do not ask Prisma to manufacture a nullable domain type.
- Prefer `Effect.if`, `Match`, `Option.match`, and collection combinators over nested ternaries,
  ad hoc type checks, branching ladders, and mutation.
- Use `Effect.retry` with a bounded, jittered `Schedule`. Never implement retry loops manually.
  Automatic SDK retries are read-only; create, update, and upload execute once unless an Effect
  caller explicitly composes retry behavior.
- Add spans and safe annotations around meaningful IO and domain boundaries. Never record secrets,
  document bodies, signed URLs, or binary content.

### Errors and schemas

- Use `Schema.TaggedError` for structured failures.
- Public and domain boundaries expose direct semantic leaf errors. Runtime schema unions group
  those errors but do not hide them inside generic wrappers.
- Integration services may use an operation error wrapping a closed union of infrastructure
  causes when that provides useful service-level context.
- Keep wire error payloads serializable and safe. Do not expose unknown causes, credentials,
  binary values, validators, or private database details.
- Prefer exact schemas and closed literals. Do not use `Schema.Unknown` as a shortcut in public
  API contracts.
- Unexpected defects remain defects. Do not convert them into expected result errors merely to
  simplify a wrapper.

### Public API, JSX, and SDK

- Keep `packages/api`, `packages/jsx`, `packages/sdk`, and their public docs editor-agnostic.
- `packages/api` owns the private contract; `packages/jsx` owns authoring; `packages/sdk` owns the
  customer client; the backend owns authentication, scoping, enrichment, persistence, and final
  validation.
- Keep one static `HttpApiBuilder.group` per public resource file. Move shared helpers and types
  into focused modules.

### Zero

- Dashboard reads use Zero so synchronization and cache invalidation remain owned by the sync
  engine.
- Queries, mutations, and helpers live in `packages/zero`; Svelte bindings live in
  `packages/zero-svelte`; backend server mutator implementations live under `apps/backend`.
- Context identifies the caller and is injected by Zero. Do not accept identity or workspace scope
  as user-controlled args.
- Use scalar subqueries only when the schema and relation constraints prove at-most-one-row
  cardinality. Read `zero-scalar-check` before adding or reviewing `{ scalar: true }`.

### Svelte

- Use Svelte 5 runes, event properties such as `onclick`, snippets, keyed `{#each}` blocks, and an
  `interface Props` destructured from `$props()`.
- Prefer `$derived` for computed state. Reserve `$effect` for external synchronization.
- In Svelte files, `let` is limited to `$state`, `$bindable`, and values whose reassignment is
  required by those state flows.
- Every new or changed dashboard UI component ships a Storybook story beside it that covers its
  loading, error, empty and populated states. Fake Zero through `setContext(ZERO_CONTEXT_KEY, ...)`
  with a `materialize` stub the way `MemoryProfilePlayground.svelte` does.
- Shape new UI with the `impeccable` skill's shape mode before writing markup, and take changes to
  existing UI through its polish mode before handoff.

## Compatibility and review

- Do not add legacy decoders, aliases, migrations, or fallback branches for behavior that has not
  shipped or data that has not been persisted.
- Compatibility code requires evidence of deployed consumers or stored data, an owner, a removal
  condition, and tests for both the compatibility and canonical path. Ask before adding it when
  those facts are unavailable.
- A new package, service, public API, or change crossing three or more architectural modules needs
  an independent adversarial review. The reviewer must inspect the actual diff for correctness,
  Effect-native alternatives, mutable state, Promise leakage, error semantics, file structure,
  compatibility creep, and missing verification.
- Calibrate review findings to the product's current stage, traffic, guarantees, and observed failure
  modes. An MVP still requires reachable-path correctness, authorization, and data integrity, but
  hypothetical scale hardening is not a blocker. Do not recommend outboxes, workflow engines,
  distributed coordination, or deep concurrency machinery without evidence that current behavior or
  an imminent requirement needs those guarantees. Prefer the smallest reliable design for the
  present system and name the concrete trigger for revisiting deferred hardening.
- Review-only requests are non-mutating. When implementation is authorized, resolve material
  findings and validate before handoff; do not use review as a substitute for testing.

## Documentation maintenance

- Update internal docs when exports, public entrypoints, architecture, workflows, validation,
  deployment, or onboarding conventions change. Package changes update the corresponding
  `docs/packages/` page.
- Capture non-obvious implementation constraints in docs or the appropriate skill, not only in
  conversation context.

## Validation

Start with the narrowest relevant package script, then widen validation in proportion to risk. Do
not invent tool versions or commands when a workspace script owns the workflow.

- Before running affected checks for code changes, inspect `pnpm test:changed --list` and
  `pnpm typecheck:changed --list`. Run the affected commands when selection is focused. A broad
  fallback is information about the selector, not a requirement to run the whole workspace locally.
- Prefer targeted local regression and smoke tests, owning-package typechecks, and relevant caller
  checks; leave broad coverage to CI. Cover all changed behavior, not just the last edited file.
  Documentation-only changes need content and diff checks, not runtime tests.
- If a minor manifest, lockfile, or configuration change selects large suites or most of the
  workspace, inspect the actual dependency/configuration impact and choose a bounded local set.
  For example, adding a test-only dependency can justify the owning tests and typecheck rather than
  every consumer suite. Do not infer low risk from diff size alone; shared runtime, schema, public
  contract, or authorization changes need representative consumer and integration coverage.
- Run broad local tests, typechecks, or builds only when explicitly requested or when a concrete
  coverage gap cannot be covered by focused checks or CI. Explain that reason before starting.
  Investigate unresolved selection inputs before narrowing; do not invent temporary tsconfigs that
  hide consumer errors. Do not rerun passing checks without a relevant new change or failure.
- Report the chosen local scope, results, and checks deferred to CI. Verify that the configured CI
  covers the deferred checks; CI remains pending until its result is observed. Local smoke success
  is not full validation or permission to merge. Run service-backed checks through `pnpm stack exec --`.
- Use the pinned package scripts/compiler. Its single-checker default also covers Svelte checks.
  Do not launch duplicate checks, increase checker counts, or switch to raw native compiler binaries
  to bypass memory limits. Wait for an existing check and inspect its result before retrying.

- Direct package tests, typechecks, builds, and service-free codegen do not require a dev stack.
- Any validation that opens a local application, Postgres, Redis, Meilisearch, Zero, backend, or
  worker must use `pnpm stack`; run service-backed commands through `pnpm stack exec --`.
- On macOS, if Testcontainers reports that it cannot find a container runtime, inspect the active
  Docker context and retry with its endpoint assigned to `DOCKER_HOST`. OrbStack commonly requires
  this explicit socket even while it is running; do not stop after the first runtime-detection
  failure.
- Use `@effect/vitest` for Effect tests and compare typed failures through `Exit` or Effect equality.
- Keep tests next to source unless the package has a stronger established convention.
- A validation failure does not authorize unrelated changes to user-authored configuration,
  environments, deployment behavior, generated-type ownership, registration, or package-manager
  state. Diagnose the failing boundary and keep the implementation scope unchanged.
- Report exactly what ran and any failure or skipped validation.

## Safety and source control

- Do not expose secrets or private data. Destructive Git, database, container, and filesystem
  operations require explicit scope and approval.
- Use `dev-stacks` for all stack lifecycle operations. Leave reusable stacks running unless the
  user requests teardown; reset, stop, and applied garbage collection require exact scope.
- All PR creation, dev merges, and production deploys follow `pr-flow`; every merge and deploy
  requires the approval specified there. Prefer Graphite for supported stacked workflows.
- When the working tree is on `dev`, offer to move to a new worktree with a fresh stack
  branch before changing anything. When it is on `main`, refuse to do any work unless the
  user explicitly overrides — `main` is production and only receives `dev` through the
  pr-flow deploy.
- Use Conventional Commits, `workspace:*` for local packages, and `catalog:` for catalog-managed
  dependencies. Effect-family packages use the named `effect` catalog: `catalog:effect`.
- Do not stage, commit, push, or create a PR unless the user asks.
