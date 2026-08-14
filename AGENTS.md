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
- Use `rg` and `rg --files` for discovery and `apply_patch` for manual edits.
- Run narrow validation first, then widen it in proportion to risk.
- Before starting local applications, stateful services, tunnels, or Playwright, load the
  `dev-stacks` skill and use `pnpm stack`; never invent ports or run an independent Compose setup.
- Never use `--ignore-scripts` for package-manager installs or related commands.

## Repository map

### Applications

- `apps/backend` — Bun and Effect Platform HTTP server, public handlers, and Zero server mutators.
- `apps/background-jobs` — BullMQ workers and scheduled jobs.
- `apps/dashboard` — SvelteKit dashboard and customer settings UI.
- `apps/connect` — embeddable and integration-facing application.
- `apps/mcp` — MCP server, tools, resources, prompts, and widgets.
- `apps/mobile` — Expo and React Native client.
- `apps/desktop` — Electron desktop client.
- `apps/landing` — marketing site.
- `apps/motion-videos` — Remotion video generation.

### Core packages

- `packages/api` — private Effect HTTP contract, wire schemas, middleware tags, and API errors.
- `packages/jsx` — editor-agnostic document authoring JSX and renderer.
- `packages/sdk` — public Effect and async clients plus JSX reexports.
- `packages/sdk-playground` — private runnable playground for both SDK client styles.
- `packages/zero` — Zero schema, queries, mutators, and shared helpers.
- `packages/zero-svelte` — Svelte bindings for Zero.
- `packages/virtual-svelte` — Svelte 5 runes adapter over `@tanstack/virtual-core`.
- `packages/zero-virtual-list` — the virtualized paginated Zero list component.
- `packages/database` — Prisma schema, migrations, generated clients, and Zero generation.
- `packages/effect` — shared Effect services, layers, errors, and test utilities.
- `packages/tiptap` — internal editor integration; also read its local `AGENTS.md`.
- `packages/ui`, `packages/ui-react-native` — shared web and native UI.
- `packages/emails` — React Email templates.
- `packages/rivetkit-effect`, `packages/rivetkit-svelte` — Rivet integrations.
- `packages/effect-atom-svelte` — Effect Atom bindings for Svelte.
- `packages/bun-plugin-sentry` — Bun build plugin for Sentry instrumentation.
- `packages/frecency`, `packages/facehash`, `packages/drizzle-prisma-generator` — focused utilities.
- `config` — shared workspace configuration.

## Skills are authoritative for specialized work

Load the relevant `.agents/skills/<name>/SKILL.md` before acting. Important routes include:

| Work | Skill |
| --- | --- |
| Local applications, stateful services, URLs, logs, service-backed commands, and E2E infrastructure | `dev-stacks` |
| Effect services, layers, errors, and tests | `effect-best-practices` |
| Public API, JSX, SDK, customer handlers, and API keys | `reintersect-api-sdk` |
| Zero query, mutation, frontend, or scalar work | `zero-queries`, `zero-mutations`, `zero-frontend`, `zero-scalar-check` |
| Virtualized list surfaces, prefetches, skeletons, or row interactivity | `zero-frontend` |
| Svelte files | `svelte-code-writer` and `svelte5-best-practices` |
| Blank-line rhythm in any source file | `whitespace-rhythm` |
| BullMQ jobs | `background-jobs` |
| In-app notification creation and digests | `notifications` |
| Web Push, browser notifications, service-worker clicks, VAPID, dismissal, or Zero wake-up | `web-push` |
| Better Auth | `better-auth-best-practices` and the matching auth skill |
| Tests and Playwright | `running-tests`, `playwright-best-practices` |
| MCP work | `mcp-apps-builder` |
| Documentation | `mintlify` |
| Library builds | `tsdown` |
| Strict maintainability review | `thermo-nuclear-code-quality-review` |
| Creating or splitting PRs, dev merges, prod deploys, pushing dev to main | `pr-flow` |

Treat the current code and package manifests as the source of truth when instructions drift.
Correct stale instructions in the same change when they materially affect future work.

## Engineering rules

### Comments

- NEVER add code comments. Adding any comment requires the user's explicit approval first,
  every time — there is no standing permission.
- Code must be self-explanatory: so elegant and clear through naming, types, and structure
  that it does not need comments. If code seems to need a comment, restructure the code.
- Non-obvious constraints belong in `docs/` or the relevant skill, never in inline comments.
- Machine-read directives (`biome-ignore`, `svelte-ignore`, `@ts-expect-error`,
  `@vitest-environment`) are not prose comments and remain allowed where required.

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
- Prefer immutable transformations. In Effect-heavy code, use `Array`, `HashMap`, `HashSet`,
  `Order`, `Option`, `Match`, and `pipe` from `effect` instead of mutable accumulation or native
  chained sorting and mapping.
- Put shared and service types in the nearest `types.ts`. A function-specific `Options` type may
  live immediately above a non-service function.
- Functions with three or more inputs take a named `Options` object.
- Let TypeScript infer function return types. Add one only when inference fails or a specific
  public boundary requires it; prefer restructuring the implementation over casts that force the
  desired type.
- Keep production files near 200 lines. More than 250 lines is a decomposition gate unless the
  file is generated, a test, a backend route module that co-locates one static HTTP resource group,
  or a Zero mutator module that co-locates one static resource group. HTTP route and Zero mutator
  resource files may be longer so their operations stay together, but orchestration must remain
  linear and compose smaller domain operations. A readable long query is acceptable; mixed domain
  logic, utilities, and deeply nested control flow are not. Split by cohesive responsibility, not
  arbitrary line ranges.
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
- A zero-argument workflow is an `Effect.gen` value, not a zero-argument `Effect.fn`. Use a named
  `Effect.fn` for parameterized operations, and do not create factories that merely return
  `Effect.gen`.
- Prefer service acquisition in this order: an `Effect.gen` that yields its services first; a
  parameterized `Effect.fn` that yields its services first; only then, at a proven adapter such as
  middleware, an `Effect.fn` receiving a service as an argument. Scrutinize service parameters
  because they usually leak dependency wiring into business APIs.
- Define every `Effect.Service` option inline in its class declaration, including `effect` or
  `scoped`, `dependencies`, and `accessors`. Do not pass a detached `make…Service()` Effect into the
  options object; extract small ordinary helpers while keeping service construction visibly owned
  by the class.
- Acquire services first, leave a blank line, then yield operation effects.
- Use Effect and Effect Platform services for platform IO and ambient capabilities:
  `FileSystem.FileSystem`, `Clock`, `Config`, and the appropriate network or persistence service.
  Do not bypass them with ambient APIs.
- Use `Effect.acquireRelease` or another scoped primitive for resources with cleanup.
- Handle expected failures with `catchTag` or `catchTags`. Avoid broad `catchAll` or `mapError`
  when the error channel contains distinct semantic cases.
- Use `Option.fromNullable` for nullable database results, then handle absence through Effect's
  tagged failure operators. Do not ask Prisma to manufacture a nullable domain type.
- Use `Effect.if`, `Match`, and collection combinators instead of nested imperative branching and
  mutation.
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
- Public list cursors are raw final-row database IDs resolved inside the same authorized and sorted
  collection. Do not sign or wrap them.
- The MVP public API has no `Idempotency-Key`, replay records, leases, or request fingerprints.
- Dashboard API-key reads query the existing Better Auth `apikey` table through Zero, not a
  duplicate projection or parallel HTTP cache. Decode its metadata strictly and copy only the
  display fields the UI needs.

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
- Use the Svelte inspection and autofix tooling required by `svelte-code-writer`.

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
- Resolve material review findings before handoff. Do not use review as a substitute for testing.

## Documentation maintenance

- Internal documentation lives in `docs/` and is configured by `docs/docs.json`.
- Update docs in the same change when exports, public entrypoints, architecture, workflows,
  validation, deployment, or onboarding conventions change.
- Update the corresponding `docs/packages/` page when package exports or behavior changes.
- Capture non-obvious implementation constraints in docs or the appropriate skill, not only in
  conversation context.

## Validation

Start with the narrowest relevant command. Use package scripts instead of inventing tool versions.

| Command | Purpose |
| --- | --- |
| `pnpm --filter <package> test` | Test one package |
| `pnpm --filter <package> typecheck` | Fast package typecheck |
| `pnpm --filter <package> typecheck:ci` | CI TypeScript validation |
| `pnpm lint:check` | Check Biome lint rules |
| `pnpm lint:whitespace <files>` | Check blank-line rhythm on touched files (see `whitespace-rhythm`) |
| `pnpm format:check` | Check formatting |
| `pnpm test` | Run workspace tests through Turbo |
| `pnpm typecheck` | Run workspace typechecks through Turbo |
| `pnpm build` | Build the workspace through Turbo |
| `pnpm knip` | Find unused code and dependencies |
| `pnpm e2e` | Run Playwright through the worktree's isolated E2E stack |

- Direct package tests, typechecks, builds, and service-free codegen do not require a dev stack.
- Any validation that opens a local application, Postgres, Redis, Meilisearch, Zero, backend, or
  worker must use `pnpm stack`; run service-backed commands through `pnpm stack exec --`.
- Local development and Playwright sign in to seeded accounts with OTP `111111`. See
  `docs/reference/test-accounts.mdx` for the seeded emails; it is the source of truth.
  These are internal development identifiers, not secrets.
- Backend tests that require secrets run through the repository's Infisical workflow.
- Use `@effect/vitest` for Effect tests and compare typed failures through `Exit` or Effect equality.
- Keep tests next to source unless the package has a stronger established convention.
- A validation failure does not authorize unrelated changes to user-authored configuration,
  environments, deployment behavior, generated-type ownership, registration, or package-manager
  state. Diagnose the failing boundary and keep the implementation scope unchanged.
- Report exactly what ran and any failure or skipped validation.

## Safety and source control

- Do not expose or log credentials, API keys, tokens, private documents, URLs containing secrets,
  or binary data.
- Do not run destructive Git, database, container, or filesystem commands without explicit scope
  and approval.
- Leave reusable dev stacks running after validation unless the user requests teardown. Never run
  direct Compose teardown, stop global Portless, or remove another worktree's processes, aliases,
  volumes, or lease; use the `dev-stacks` workflow for exact current-worktree ownership.
- Starting or reusing the current worktree's non-destructive stack does not require separate user
  approval. Reset, stop, and applied garbage collection retain their explicit scope requirements.
- Prefer Graphite for stacked branch and PR workflows when it supports the required operation.
- All PR creation, dev merges, and prod deploys follow the `pr-flow` skill: PRs stay under
  500 changed source lines (stack larger changes), every dev merge and every prod deploy
  requires explicit user approval, and prod deploys overwrite `main` with `dev` via
  `git push origin dev:main --force-with-lease` only after the dev-HEAD deployment gate passes.
- When the working tree is on `dev`, offer to move to a new worktree with a fresh stack
  branch before changing anything. When it is on `main`, refuse to do any work unless the
  user explicitly overrides — `main` is production and only receives `dev` through the
  pr-flow deploy.
- Use Conventional Commits, `workspace:*` for local packages, and `catalog:` for catalog-managed
  dependencies.
- Do not stage, commit, push, or create a PR unless the user asks.
