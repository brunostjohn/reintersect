# AGENTS.md

## Project Overview

Reintersect is a pnpm monorepo (pnpm 10.30) using Turborepo for orchestration. The backend runs on Bun with Effect-TS; the frontend uses Svelte 5 (SvelteKit) with Tailwind CSS. Biome handles formatting and linting (not ESLint/Prettier).

## Memory Usage (CRITICAL)
**One line, detailed** - Keep each memory on a single line to avoid git conflicts. Be detailed but concise. Include file references where applicable (e.g., "See: path/to/file.py").
- `memory_recall()` at session START and before answering any questions
- **NEVER** use `memory_remember()` automatically - only when user explicitly asks to remember something
- If user asks to remember: store as patterns, decisions, learnings, preferences, blockers, or context
- If new info contradicts existing memory: ask user before using `memory_forget()` + `memory_remember()`
- **End of session or task**: If significant patterns, decisions, or learnings were discovered, ask user: "Would you like me to remember [specific thing]?"
**Use memory_recall freely. Use `memory_remember()` when you encounter something non-obvious that could be useful for future sessions and isn't covered in the AGENTS.md/CLAUDE.md file.**
### Memory Types
| Type | Use For | Example |
|------|---------|---------|
| decision | Architecture/design choices | "Using Drizzle ORM over Prisma for type safety. See: src/db/schema.ts" |
| learning | Codebase discoveries | "Auth tokens stored in httpOnly cookies, not localStorage. See: src/auth/session.ts" |
| preference | User/project preferences | "User prefers functional components over class components" |
| blocker | Known issues | "Websocket reconnection fails on Safari - tracking in issue #42" |
| context | Feature/system info | "Payment integration uses Stripe in test mode. API keys in .env.local" |
| pattern | Code patterns | "All API routes follow /api/v1/[resource]/[action] pattern. See: src/routes/" |
### Memory Scopes
Use scopes to organize memories logically:
| Scope | Use For |
|-------|---------|
| `project` | Project-wide decisions and patterns |
| `user` | User-specific preferences |
| `auth` | Authentication/authorization context |
| `api` | API design decisions |
| `database` | Database schema and query patterns |
| `testing` | Testing strategies and known issues |
| `deployment` | Deployment and infrastructure notes |

## Repository Structure

- `apps/backend` — Effect Platform HTTP API on Bun (main server)
- `apps/dashboard` — SvelteKit 5 web app (client-side rendered)
- `apps/landing` — SvelteKit 5 marketing site
- `apps/background-jobs` — Bun-based background worker (BullMQ)
- `apps/desktop` — Electron app
- `apps/mobile` — Expo React Native app
- `apps/motion-videos` — Remotion video generation
- `packages/database` — Prisma schema, migrations, generated client
- `packages/effect` — Shared Effect-TS services, errors, and layers
- `packages/ui` — Shared Svelte component library (shadcn-style, bits-ui)
- `packages/tiptap` — TipTap editor integration (Svelte bindings)
- `packages/emails` — React Email templates
- `packages/rivetkit-effect`, `packages/rivetkit-svelte` — Rivet Actor bindings
- `packages/effect-atom-svelte` — Effect atom state for Svelte
- `config/` — Shared Tailwind config

## Documentation Maintenance

- Internal docs live in `docs/` and are a Mintlify site configured by `docs/docs.json`.
- When changing package exports, public entrypoints, app architecture, build/deploy workflows, testing flows, or code patterns that affect onboarding, update the relevant docs in the same change.
- When you discover non-obvious implementation details while making changes, capture them in the docs instead of leaving them only in chat context.
- Package export changes must update the corresponding package reference page under `docs/packages/`.

## Build / Lint / Test Commands

### From the root

| Command | Description |
|---|---|
| `pnpm build` | Build all packages/apps via Turbo |
| `pnpm test` | Run all tests via Turbo |
| `pnpm lint` | Biome lint with auto-fix |
| `pnpm lint:check` | Biome lint (check only, no writes) |
| `pnpm format` | Biome format with auto-fix |
| `pnpm format:check` | Biome format (check only) |
| `pnpm typecheck` | Typecheck all packages via Turbo |
| `pnpm knip` | Find unused code/dependencies |
| `pnpm e2e` | Run Playwright E2E tests |

### Single package

```sh
# Run tests for a specific package
pnpm --filter @reintersect/backend test

# Run a single test file within a package directory
vitest run src/mutations/server/team.test.ts
```

### Typechecking variants

- SvelteKit apps: `svelte-fast-check --incremental` (dev), `svelte-check` (CI)
- Non-Svelte packages: `tsgo --noEmit` (dev), `tsc --noEmit` (CI)

### Backend-specific

Backend tests need secrets via Infisical: `infisical run --env=dev -- vitest`. Tests use PGlite (in-memory PostgreSQL) — no Docker needed for unit tests.

## Code Style

### Formatter (Biome)

- Indent: spaces (2)
- Line width: 100 characters
- Line endings: LF
- Semicolons: always (Biome default)
- Biome `info` diagnostics are non-blocking for agents. Do not change code solely to satisfy info-level diagnostics such as `noMagicNumbers`; only fix warnings/errors unless the user explicitly asks for info diagnostics to be addressed.

### Import Ordering (enforced by Biome)

Strict group ordering:
1. Type imports (`import type ...`)
2. Node built-ins with `node:` protocol (`import { readFile } from "node:fs"`)
3. External packages
4. Svelte framework (`svelte`, `@svelte/**`)
5. Effect framework (`effect`, `@effect/**`, `effect-query`)
6. Workspace packages (`@reintersect/**`)
7. SvelteKit aliases (`$lib/**`, `$app/**`, `$types/**`)
8. Path aliases (`@/**` maps to `src/`)
9. Relative paths

Run `biome format --write .` or `biome lint --write .` to auto-fix.

### Exports

- **Named exports only** — default exports are banned (`noDefaultExport: "error"`).
- Exceptions: config files, Expo routes, Storybook, email templates.
- Barrel files use `export * from "./module"`.

### Types & Language

- **No enums** — use union types or `as const` objects.
- **Prefer interfaces over type aliases** when describing object shapes. Use `type` for unions, intersections, primitives, utility-composed types, mapped types, and other cases interfaces cannot express cleanly.
- **No inferrable type annotations** — let TypeScript infer when obvious.
- **No nested ternaries**.
- **Use destructuring** for object/array access.
- **Use `node:` protocol** for Node.js built-in imports.
- **No floating promises** — all promises must be awaited or returned.
- **Strict TypeScript** enabled.

### Naming Conventions

| Entity | Convention | Example |
|---|---|---|
| Variables, functions | `camelCase` | `teamServerMutators`, `runMutator` |
| Classes, services | `PascalCase` | `RedisClientService`, `PrismaService` |
| Error classes | `PascalCase` + `Error`/`Cause` | `RedisError`, `RedisGetCause` |
| Layer constants | `PascalCase` + `Layer`/`Live` | `LivePrismaLayer`, `TeamApiLive` |
| Test ID constants | `SCREAMING_SNAKE_CASE` | `BRUNO_MEMBER_ID` |
| Svelte components | `PascalCase` filenames | `PostActionsDropdown.svelte` |
| Svelte modules | `camelCase.svelte.ts` | `useTimestamp.svelte.ts` |
| Function arg types (3+ props) | `PascalCase` + `Options` | `CreateTeamOptions`, `SendMessageOptions` |
| Component props types | `PascalCase` + `Props` | `ButtonProps`, `PostActionsDropdownProps` |

## Error Handling

### Effect-TS Error/Cause Pattern

Two-level hierarchy used throughout:

**Cause classes** (specific failure reasons):
```typescript
export class RedisGetCause extends Schema.TaggedError<RedisGetCause>("RedisGetCause")(
  "RedisGetCause",
  { originalError: Schema.optional(Schema.Unknown), message: Schema.String },
) {}
```

**Error class** (wraps a union of causes):
```typescript
export const RedisCause = Schema.Union(RedisGetCause, RedisSubscribeCause);
export class RedisError extends Schema.TaggedError<RedisError>("RedisError")("RedisError", {
  cause: RedisCause,
}) {}
```

**HTTP-annotated errors** (for API responses):
```typescript
export class DbError extends Schema.TaggedError<DbError>("DbError")(
  "DbError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 502 }),
) {}
```

**Simpler domain errors**:
```typescript
export class InvalidArgumentException extends Data.TaggedError("InvalidArgumentException")<{
  readonly message: string;
}> {}
```

### Effectful Code Pattern

Always use `Effect.fn` with generator functions:
```typescript
Effect.fn("team.create.server")(function* ({ args, ctx }) {
  const tx = yield* TransactionService;
  yield* assertCuid(id);
  yield* tx.mutate.team.insert({ /* ... */ });
})
```

- `Effect.tryPromise({ try, catch })` for wrapping external async calls.
- `Effect.try({ try, catch })` for sync fallible operations.
- `Option.fromNullable` for null handling.
- `Effect.provide()` for injecting layers into effects.
- `Effect.withSpan()` / `Effect.annotateCurrentSpan()` for observability.

### Service Definition

```typescript
export class Stripe extends Effect.Service<Stripe>()("@reintersect/backend/stripe/Stripe", {
  effect: Effect.gen(function* () {
    const key = yield* Config.redacted("STRIPE_SECRET_KEY_V2");
    return { /* methods returning Effects */ };
  }),
}) {}
```

## Zero Queries

Queries live in `apps/backend/src/queries/` and use the `@rocicorp/zero` query builder wrapped with Effect Schema validation. Queries are registered in `apps/backend/src/queries/index.ts` via `defineQueries`.

### Defining a Query

Every query uses the Effect `defineQuery` wrapper from `@/zero/effect/query`:

```typescript
import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";

export const myQuery = defineQuery(
  Schema.Struct({ memberId: Schema.String, postId: Schema.String }),
  ({ args: { memberId, postId }, ctx: { orgId, userId } }) =>
    builder.teamMessageBoardPost
      .where("id", "=", postId)
      .whereExists(/* ... */)
      .related("author", (q) => q.related("user").one())
      .one(),
);
```

- First argument: an Effect `Schema.Struct(...)` that validates `args`.
- Second argument: a function receiving `{ args, ctx }` and returning a Zero query.
- `args` — explicitly passed parameters (what you're looking for).
- `ctx` — session context injected by Zero: `{ memberId: string, orgId: string, userId: string }` (who is asking). Always available even if not destructured.

### Query Result Types

Export result types using `QueryResultType` for consumption by the dashboard:

```typescript
import type { QueryResultType } from "@reintersect/database/zero";
export type MyQueryResult = QueryResultType<typeof myQuery>;
```

If the query uses `.one()`, the result is `T | undefined`. Otherwise `T[]`.

### Query Methods

| Method | Description |
|---|---|
| `.where("field", "=", value)` | Equality filter. Also supports `"!="`, `"IN"`, `"IS"`, `"ILIKE"`. |
| `.where(({ or, and, cmp, not, exists }) => ...)` | Expression factory for complex conditions. |
| `.whereExists("rel", cb, opts?)` | Filter by existence of related rows. |
| `.related("rel", cb?)` | Include related data in result. Nestable. |
| `.one()` | Return single row or `undefined` instead of array. |
| `.orderBy("field", "asc" \| "desc")` | Sort results. |
| `.limit(n)` | Cap returned rows. |
| `.start({ id }, opts?)` | Cursor-based pagination. |

### ZQL Helpers (`@/zero/helpers`)

Shared ZQL helpers live in `apps/backend/src/zero/helpers/`. Both queries and mutators import from `@/zero/helpers`.

Helpers are organized into separate files by entity:
- `user.ts` — user-related helpers
- `member.ts` — member-related helpers
- `teamMember.ts` — teamMember-related helpers
- `team.ts` — team-related helpers
- `post.ts` — post-related helpers
- `comment.ts` — comment-related helpers
- `pagination.ts` — pagination schema combinators and query helpers

#### Naming Convention

Helpers use short, verb-based names organized by entity:

| Entity | Helpers |
|---|---|
| user | `hasName`, `isUser(ctx)` |
| member | `isActive`, `isActiveMemberByUserId(ctx)`, `isMember(ctx)`, `isAdminOrOwner(ctx)` |
| teamMember | `isTeamMember(ctx)`, `isActiveTeamMemberBySession(ctx)` |
| team | `hasAccess(ctx)`, `hasActiveTeamMemberBySession(ctx)`, `bySlug(ctx, slug)` |
| post | `inAccessibleTeam(ctx)`, `inAccessibleTeamBySession(ctx)`, `postReactions`, `myPostSub(ctx)` |
| comment | `inAccessiblePost(ctx)`, `inAccessiblePostBySession(ctx)`, `commentReactions`, `myCommentSub(ctx)` |

#### Helper Types

**Low-level helpers** — plain callbacks, no context. Cannot use `{ scalar: true }`:

```typescript
.whereExists("user", hasName)
.whereExists("member", isActive)
.related("reactions", postReactions)
```

**HOC-style helpers** — parameterised by context (`SessionCtx` = `{ memberId, userId, orgId }`). Pin unique IDs for scalar safety:

```typescript
// Auth validation (scalar-safe on one-to-one relationships)
.whereExists("user", isUser(ctx), { scalar: true })
.whereExists("member", isMember(ctx), { scalar: true })

// Team access (NOT scalar on teamMembers — use without { scalar: true })
.whereExists("teamMembers", isTeamMember(ctx))
.whereExists("team", hasAccess(ctx))

// Team by slug (scalar-safe — slug+orgId is unique)
.whereExists("team", bySlug(ctx, circleSlug), { scalar: true })

// Admin check (scalar-safe)
.whereExists("members", isAdminOrOwner(ctx), { scalar: true })

// Subscription helpers (use with .related)
.related("subscribers", myPostSub(ctx))
.related("subscribers", myCommentSub(ctx))
```

#### Composing Helpers

```typescript
.whereExists(
  "team",
  (q) => bySlug(ctx, circleSlug)(q).whereExists("teamMembers", isTeamMember(ctx)),
  { scalar: true },
)
```

**Prefer helpers over inlining.** For deep auth chains, use `hasAccess(ctx)` instead of manually chaining `team -> teamMembers -> member -> user`.

### Pagination Helpers (`@/zero/helpers/pagination`)

Schema combinators and query helpers for pagination:

```typescript
import { WithPagination, paginate, paginateOptional } from "@/zero/helpers";

// Pipeable schema combinator — adds limit, dir, start to your schema
export const myQuery = defineQuery(
  Schema.Struct({ postId: Schema.String }).pipe(WithPagination()),
  ({ args: { postId, limit, dir, start }, ctx }) =>
    paginate(
      builder.post.where("id", "=", postId),
      { limit, dir, start },
    ),
);

// Optional pagination (all fields optional)
export const postsInCircle = defineQuery(
  Schema.Struct({ circleSlug: Schema.String }).pipe(WithPagination({ optional: true })),
  ({ args: { circleSlug, limit, dir, start }, ctx }) =>
    paginateOptional(
      builder.post.whereExists("team", bySlug(ctx, circleSlug), { scalar: true }),
      { limit, dir, start },
    ),
);
```

**Pagination helpers:**

| Helper | Description |
|---|---|
| `WithPagination()` | Pipeable combinator that adds required `limit`, `dir`, `start` fields |
| `WithPagination({ optional: true })` | Pipeable combinator that adds optional `limit`, `dir`, `start` fields |
| `paginate(query, args)` | Applies ordering, limit, and cursor to a query (required pagination) |
| `paginateOptional(query, args)` | Applies ordering, limit, and cursor if provided; defaults to `desc` order |
| `PaginationArgs` | Schema for manual use: `{ limit, dir, start }` |

### Scalar Subqueries

Scalar subqueries are a performance optimization. Instead of a join at query time, Zero pre-resolves the subquery and rewrites it as a simple equality check. Add `{ scalar: true }` to `whereExists` or `exists` calls.

**Rules for scalar subqueries:**
1. The subquery **must return at most one row** — constrain by `id` (primary key) or another field combination guaranteed to be unique.
2. Best for **stable lookup data** (user IDs, org IDs, team identity) — not for rapidly-changing data.
3. For `team` lookups, `slug + orgId` is unique (enforced at the application level), so `q.where("slug", "=", slug).where("orgId", "=", orgId)` qualifies.
4. `id` alone always qualifies (it's the primary key on every table).

**How to make a non-scalar `whereExists` into a scalar:**

Add the relevant `id` constraint. If you have the id available (from `args` or `ctx`), add it:

```typescript
// NOT scalar — no unique constraint:
.whereExists("member", (q) => q.where("deactivated", "=", false))

// SCALAR — added id constraint:
.whereExists(
  "member",
  (q) => q.where("id", "=", memberId).where("deactivated", "=", false),
  { scalar: true },
)
```

**Nested scalar chains** — apply `{ scalar: true }` at each level when the constraint holds:

```typescript
.whereExists(
  "organization",
  (q) => q.where("id", "=", orgId).whereExists(
    "members",
    (q) => q.where("id", "=", memberId).where("deactivated", "=", false).whereExists(
      "user",
      (q) => q.where("id", "=", userId).where("firstName", "!=", "null").where("lastName", "!=", "null"),
      { scalar: true },
    ),
    { scalar: true },
  ),
  { scalar: true },
)
```

**Team scalar with slug + orgId** (use `ctx.orgId` when not in args):

```typescript
.whereExists(
  "team",
  (q) => q.where("slug", "=", circleSlug).where("orgId", "=", orgId),
  { scalar: true },
)
```

**When NOT to use scalar:**
- ILIKE search queries (multiple rows can match).
- `whereExists` on a many-relationship where you don't have the id (e.g., listing all team members — can't pin one id).
- Inside `.related()` callbacks where you're iterating over unknown rows.
- `exists()` in expression builders where the subquery intentionally matches multiple rows.

### Registering Queries

Add new query modules to `apps/backend/src/queries/index.ts`:

```typescript
export const queries = defineQueries({
  circles: circleQueries,
  orgs: orgQueries,
  // ... add new modules here
});
```

## Testing

### Framework

- **Vitest** for all tests. **`@effect/vitest`** for Effect-TS tests.
- **PGlite** (in-memory PostgreSQL) for database tests — no Docker needed.
- **Playwright** for E2E tests (`apps/dashboard/e2e/`).

### Test File Conventions

- Co-located with source: `feature.ts` + `feature.test.ts` in the same directory.
- E2E files: `*.spec.ts` in `e2e/` directories.

### Effect Test Pattern

```typescript
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";

describe("team.create", () => {
  it.effect("should validate id", Effect.fn(function* () {
    const result = yield* runMutator(/* ... */).pipe(Effect.exit);
    expect(result).toStrictEqual(Exit.fail(new IdError({ /* ... */ })));
  }, Effect.provide(createServerTestLayer({ seed: true }))));
});
```

### Test Layers

Mock layers are in `@reintersect/effect/test`:
```typescript
export const TestLayer = Layer.mergeAll(
  ExpoTestLayer, MeilisearchTestLayer, PosthogTestLayer,
  RedisTestLayer, ResendTestLayer, S3TestLayer, StripeTestLayer,
);
```

## E2E Tests (Playwright)

### Structure

```
apps/dashboard/e2e/
  setup/              — auth.setup.ts, global.setup.ts, global.teardown.ts
  fixtures/           — custom test fixtures and helpers
  authenticated/      — tests requiring login, grouped in per-feature folders (posts/, circles/, comments/, messages/, etc.)
  unauth.spec.ts      — unauthenticated redirect tests
  assets/             — test images
  .auth/              — persisted storage state (gitignored)
```

### Running E2E Tests

```sh
pnpm e2e                                          # run all E2E tests
pnpm --filter @reintersect/dashboard e2e          # same, explicit filter
npx playwright test --project="authenticated chromium"  # single project
npx playwright test e2e/authenticated/posts/posts.spec.ts  # single file
npx playwright test e2e/authenticated/posts                # one feature folder
```

Playwright launches 5 servers automatically: Docker containers (Postgres :5437, Redis :6377, Meilisearch :7707), frontend (Vite preview :5177), backend (Bun :3007), background worker (Bun :3008), and Zero cache (:4747). The database is reset and seeded on every run.

### Authentication

Tests use Playwright's **storage state** pattern:
- `auth.setup.ts` logs in as two users via OTP (hardcoded `111111` in dev): admin (`brunost.john@icloud.com`) and user (`fabia@reintersect.com`).
- Storage state saved to `e2e/.auth/admin.json` and `e2e/.auth/user.json`.
- The `users.ts` fixture provides `adminPage` and `userPage` — two simultaneously authenticated pages.

### Custom Fixtures

Import from `$e2e/fixtures` (path alias configured in svelte.config.js):

```typescript
import { test, makeCircle, makePost } from "$e2e/fixtures";

test("admin can create a post", async ({ adminPage, userPage, browser }) => {
  const { slug, deleteCircle } = await makeCircle({ page: adminPage });
  const { title, deletePost } = await makePost({ page: adminPage, circleSlug: slug });
  // ... assertions ...
  await deletePost();
  await deleteCircle();
});
```

**Available helpers:** `makeCircle`, `makePost`, `makePostReaction`, `sendMessage`, `navigateToPerson`, `addMemberToCircle`, `removeMemberFromCircle`, `setCircleMemberRole`. Each returns a cleanup function (`deleteCircle`, `deletePost`, etc.).

### Custom Svelte Locator

A custom Playwright selector engine (`e2e/fixtures/svelteLocator.ts`) lets you target Svelte components by their filename. This is NOT a built-in Playwright feature — it's a project-specific engine registered via `playwright.selectors.register("svelte", ...)` in `e2e/fixtures/extendedTest.ts`.

**How it works under the hood:**
1. In dev/test mode (`VITE_PLAYWRIGHT=true`), Svelte attaches a `__svelte_meta` property to every component's root DOM element. This contains `{ loc: { file, line, column }, parent }` where `file` is the absolute path to the `.svelte` source file.
2. The engine queries all DOM elements, filters for those with `__svelte_meta`, then matches by extracting the filename from the path (e.g., `/src/lib/components/PostActionsDropdown.svelte` → `PostActionsDropdown`).
3. The selector string is just the component filename without `.svelte` — e.g., `"svelte=PostActionsDropdown"` matches elements whose `__svelte_meta.loc.file` ends with `PostActionsDropdown.svelte`.

**It only works when `VITE_PLAYWRIGHT=true`** — this env var enables Svelte dev metadata in the build. Without it, `__svelte_meta` won't exist and no elements will match.

**It can be finnicky.** Not every component is reliably found by its filename. Some components don't attach `__svelte_meta` to a root element (e.g., components that render fragments, use `{@render}`, or come from libraries like bits-ui). If `svelte=MyComponent` doesn't find anything, don't be surprised — try the parent or child component name instead, or fall back to a different selector strategy. This is why the tests use `svelte=alert-dialog-action` (a bits-ui internal element) rather than the parent AlertDialog component. Experiment and use whatever actually matches.

**Basic usage:**
```typescript
// Find the first element rendered by PostActionsDropdown.svelte
page.locator("svelte=PostActionsDropdown")

// Find all MessageGroup component instances
page.locator("svelte=MessageGroup")
```

**Chaining with other locators** — the Svelte locator returns the component's root DOM element, so you can chain standard Playwright locators on it:
```typescript
// Find a button inside a specific component
page.locator("svelte=PostView").getByRole("button", { name: "😂" })

// Find a component, then locate a child component inside it
page.locator("svelte=MessageBoardPostPreview").locator("svelte=PostActionsDropdown")

// Filter component instances by text content
page.locator("svelte=MessageGroup").filter({ hasText: content })

// Find a child component and then a nested icon inside it
postPreview.locator("svelte=MessageBoardPostActions").locator(".lucide-smile-plus")
```

**Real-world patterns from the test suite:**
```typescript
// Click a dropdown rendered by a specific Svelte component
await page.locator("svelte=PostActionsDropdown").click();

// Find a confirm button inside an alert dialog component
await page.locator("svelte=alert-dialog-action").click();

// Find a post preview that contains specific text, then interact with it
const postPreview = page
  .locator("svelte=MessageBoardPostPreview")
  .filter({ hasText: postTitle });
await postPreview.locator("svelte=PostActionsDropdown").click();

// Assert visibility on a component's child
await expect(page.locator("svelte=MessagePartner").getByText("Fabia")).toBeVisible();
```

### Selector Priority

1. `data-testid` attributes — `page.getByTestId("circleComposerButton")`. Use `testIdProps("id")` from `$lib/utils.ts` to add them conditionally (only when `VITE_PLAYWRIGHT=true`).
2. `svelte=ComponentName` — custom locator for Svelte components (see above).
3. ARIA roles — `page.getByRole("button", { name: /^Create$/ })`.
4. Labels/placeholders — `page.getByLabel("Email")`.
5. CSS selectors — last resort: `page.locator("[contenteditable=true]")`.

### E2E Conventions

- **Create-and-teardown pattern**: every test that creates resources returns a cleanup function and calls it at the end. Tests are self-cleaning.
- **Unique identifiers**: use `createId()` from `@paralleldrive/cuid2` for names/slugs to prevent collisions in parallel runs.
- **Explicit waits**: use `waitFor()`, `toHaveURL()`, `toBeVisible({ timeout })` — never arbitrary `sleep`.
- **Two-user tests**: use `adminPage` and `userPage` to test visibility across users.
- **File naming**: specs are `camelCase.spec.ts`, fixtures are `camelCase.ts`.

## Svelte Conventions

- **Svelte 5 runes**: `$state()`, `$derived()`, `$effect()`, `$props()`, `$bindable()`.
- **Prefer `$derived` over `$effect`** for computed values.
- **Use `onclick` not `on:click`** — the `on:` syntax is deprecated.
- **Props**: Declare `interface Props { ... }` then `const { ... }: Props = $props()`.
- **Complex state**: Move to class-based stores (`*.svelte.ts`) when 3+ `$state` variables.
- **Snippets**: Use `{#snippet}` / `{@render}` for composition (not slots).
- **Each blocks**: Always provide keys: `{#each items as item (item.id)}`.

## Backend Architecture

- **Effect Platform HTTP API** — declarative API definitions with `HttpApi` / `HttpApiGroup` / `HttpApiEndpoint`.
- **Handler layers**: `HttpApiBuilder.group(Api, "GroupName", (handlers) => ...)`.
- **Zero mutations**: Two-tier (client + server) mutators for offline-first sync.
- **Middleware**: `AuthMiddleware`, `OrgMiddleware`, `PaidMiddleware` with corresponding `*Live` layers.

## Observability

Two vendors: **Axiom** (OTel traces + Pino logs) and **Sentry** (errors, performance, replays, source maps). Both MCPs are available.

### Axiom Datasets

One dataset per app × environment. Service name is set in each app's OTel setup.

| Dataset | Kind | App | `service.name` |
|---|---|---|---|
| `dev-reintersect-backend` / `production-reintersect-backend` | otel.traces | `apps/backend` | `reintersect-backend` — `apps/backend/src/sentry.ts:102` |
| `dev-reintersect-worker` / `production-reintersect-worker` | otel.traces | `apps/background-jobs` | `reintersect-background-jobs` — `apps/background-jobs/src/instrument.ts:103` |
| `dev-reintersect-mcp` | otel.traces | `apps/mcp` | `reintersect-mcp` — `apps/mcp/src/sentry.ts:100` |
| `production-reintersect-mcp` | events | `apps/mcp` | n/a — this one receives Pino logs only, not OTel |

- **OTel export**: `OTLPTraceExporter` → `https://api.axiom.co/v1/traces` with `Authorization: Bearer ${AXIOM_TOKEN}` and `X-Axiom-Dataset: ${AXIOM_DATASET}`. Wired in backend/mcp `src/sentry.ts` and background-jobs `src/instrument.ts`.
- **Pino logs**: `@axiomhq/pino` transport in each app's `src/log.ts`, plus shared factory in `packages/effect/src/services/log.ts` (reads `process.env.AXIOM_DATASET` / `AXIOM_TOKEN`).
- `AXIOM_DATASET` is injected per-app in the `dev` / `build:basic` scripts of each `package.json`. `apps/landing` and `apps/motion-videos` are not instrumented.

### Sentry Projects

Org `reintersect`, region `https://de.sentry.io`, org id `o4508829613686784`.

| Sentry project | App | DSN source | Sentry SDK |
|---|---|---|---|
| `backend` | `apps/backend` | `env.SENTRY_DSN` — `apps/backend/src/sentry.ts` | `@sentry/bun` + `@sentry/node` + `@sentry/opentelemetry` |
| `background-tasks` | `apps/background-jobs` | `env.SENTRY_DSN` — `apps/background-jobs/src/instrument.ts` | same as backend |
| `mcp` | `apps/mcp` | `env.SENTRY_DSN` — `apps/mcp/src/sentry.ts` | `@sentry/node` + `@sentry/opentelemetry` |
| `mcp-widgets` | React widgets inside `apps/mcp/resources/**` | hardcoded DSN `…/4511191573987408` in `apps/mcp/resources/lib/components/MCPWidgetShell.tsx` | `@sentry/react` (inline `initSentry` because `mcp-use` doesn't support Sentry out of the box) |
| `dashboard` | `apps/dashboard` | `PUBLIC_SENTRY_DSN` from `$env/static/public` — `apps/dashboard/src/lib/sentry.ts` | `@sentry/sveltekit` + `sentrySvelteKit` vite plugin (`apps/dashboard/vite.config.ts:83`) |
| `desktop` | `apps/desktop` | hardcoded DSN `…/4509435746517072` — `apps/desktop/src/index.ts:18` | `@sentry/electron` + `sentryVitePlugin` |
| `mobile` | `apps/mobile` | `EXPO_SENTRY_DSN` — `apps/mobile/lib/sentry.ts` | `@sentry/react-native` (Expo plugin in `app.json`, Metro config in `metro.config.js`) |

`apps/landing` and `apps/motion-videos` have no Sentry integration.

### Shared Backend Init Pattern (backend / background-jobs / mcp)

Same skeleton in all three, each in a single init file imported for side-effects at the top of `src/index.ts`:

1. `register("@opentelemetry/instrumentation/hook.mjs")` (skipped under `VITEST` / `IN_PLAYWRIGHT`).
2. Sentry `init()` with `skipOpenTelemetrySetup: true`, `tracesSampleRate: 1.0`, `release: COMMIT_SHORT_SHA`, and integrations: `prismaIntegration`, `redisIntegration` (with `reintersect::*` cache prefixes), `postgresIntegration`, `vercelAIIntegration`, `zodErrorsIntegration`, `extraErrorDataIntegration`, `posthog-node`'s `sentryIntegration(posthog, { organization, projectId })`, and `effectIntegration` from `@reintersect/effect/utils`.
3. `NodeSdk.layer` with dual `BatchSpanProcessor`s (one local exporter + one Axiom `OTLPTraceExporter`), `SentrySpanProcessor`, `IORedisInstrumentation`, `getNodeAutoInstrumentations()`, `PrismaInstrumentation`, `PinoInstrumentation`.
4. Export `effectOpenTelemetry` (the `NodeSdk.layer`) and `SentryLayer` (`sentryEffectLayer(sentryOptions)` from `@sentry/effect`) — both short-circuit to `Layer.empty` under `VITEST` / `IN_PLAYWRIGHT`.

### Effect ↔ Sentry Bridge

`packages/effect/src/utils/effectSentry.ts` exports `effectIntegration`, a Sentry `Integration` whose `preprocessEvent` unwraps Effect `FiberFailure`s via `Cause.squash` so the actual domain error shows up in Sentry instead of the fiber wrapper. Used in every backend Sentry `init()`.

### Envelope / PostHog Proxies

`apps/backend/src/routes/proxies.ts`:

- `SentryProxy` at `/envelope` — forwards Sentry envelopes from the browser to `o4508829613686784.ingest.de.sentry.io` with a DSN-allowlist check. The dashboard tunnels through it via `tunnel: ${API_URL}/envelope` in `apps/dashboard/src/lib/sentry.ts:71` to bypass ad blockers.
- `PosthogProxy` at `/events/*` — same idea for PostHog (`eu.i.posthog.com` / `eu-assets.i.posthog.com`). Legacy: browser PostHog (dashboard + landing) now sends directly to the PostHog managed reverse proxy `https://n.reintersect.com`; this route is kept only so cached pre-switch dashboard bundles keep delivering events.

### MCP-Specific Instrumentation

`apps/mcp/src/lib/sentryMcpMiddleware.ts` registers `server.use(...)` middleware around `mcp:tools/call`, `mcp:resources/read`, `mcp:prompts/get`, wrapping each handler in `startSpan({ op: "mcp.server", ... })` with attributes like `mcp.method.name`, `mcp.tool.name`, `mcp.resource.uri`, `mcp.prompt.name`, `mcp.session.id`, `mcp.request.argument.*`, `mcp.tool.result.is_error`, `mcp.tool.result.content_count`. Imported for side effects from `apps/mcp/src/index.ts:12`. Individual tool/resource/prompt factories (`createEffectTool.ts`, `createEffectPrompt.ts`, `createEffectResourceTemplate.ts`) also call `captureException` on failure.

### Required Env Vars

| Var | Apps | Notes |
|---|---|---|
| `SENTRY_DSN` | backend, background-jobs, mcp | per-project DSN |
| `SENTRY_ORG` / `SENTRY_PROJECT_ID` | backend, background-jobs, mcp | fed into `posthog-node`'s `sentryIntegration` |
| `PUBLIC_SENTRY_DSN` / `PUBLIC_SENTRY_ORG` / `PUBLIC_SENTRY_PROJECT_ID` | dashboard | `$env/static/public` — shipped to the browser |
| `EXPO_SENTRY_DSN` | mobile | read at runtime from `process.env` |
| `SENTRY_AUTH_TOKEN` | backend, background-jobs, mcp, dashboard, desktop | build-time only, for source-map / debug-id upload |
| `AXIOM_TOKEN` | backend, background-jobs, mcp | OTel + Pino |
| `AXIOM_DATASET` | backend, background-jobs, mcp | hardcoded per-app in the `dev` / `build:basic` scripts |

Tests skip all Sentry + OTel setup when `VITEST` or `IN_PLAYWRIGHT` is set.

## Expo / EAS (apps/mobile)

Single Expo app at `apps/mobile`. The Expo MCP at `https://mcp.expo.dev/mcp` (configured in `.mcp.json`) provides build/workflow/library/docs/TestFlight tooling.

### App Identity

| Field | Value | Source |
|---|---|---|
| `appId` (UUID) | `db64070f-5257-4375-bff9-8463cc431832` | `apps/mobile/app.json` `extra.eas.projectId` |
| `appFullName` | `@reintersect/reintersect` | derived from `owner` + `slug` |
| iOS / Android bundle id | `com.reintersect.mobile` | `apps/mobile/app.json` `ios.bundleIdentifier` / `android.package` |
| iOS App Store Connect ID | `6759608225` | `apps/mobile/eas.json` `submit.production.ios.ascAppId` |
| EAS Updates URL | `https://u.expo.dev/db64070f-5257-4375-bff9-8463cc431832` | `apps/mobile/app.json` `updates.url` |
| `runtimeVersion` policy | `appVersion` | `apps/mobile/app.json` |
| `appVersionSource` | `remote` | `apps/mobile/eas.json` — EAS owns the build number |

### EAS Build Profiles (`apps/mobile/eas.json`)

| Profile | channel | distribution | env | notes |
|---|---|---|---|---|
| `production` | `production` | `STORE` | `production` | `autoIncrement` |
| `preview` | `preview` | `INTERNAL` | `preview` | extends `production` |
| `development` | `development` | `INTERNAL` | `development` | extends `production`, `developmentClient: true` |

Submit profile `production`: iOS → `ascAppId 6759608225`; Android → `track: internal`.

### EAS Workflows (server-side, NOT in the repo)

There is **no `.eas/workflows/` directory** in the repo. Workflows are stored on Expo's side and triggered by the Expo GitHub App (`GitHub App · @reintersect`):

| Filename (on Expo) | Trigger | Jobs |
|---|---|---|
| `publish-production.yaml` (id `7bba742b-321e-4b96-bf9e-13997b7bcba6`) | push to `refs/heads/main` | `build-android` (production) → `build-ios` (production) → `submit_ios` (TestFlight) |
| `build-dev-client.yaml` (id `2d239edd-a18d-42e4-b2e2-4938b892d6d5`) | push to `refs/heads/dev` | `build-ios` (development) + `build-android` (development) — both `developmentClient: true` |

The repo's `.github/workflows/*.yml` deal with the backend / dashboard / desktop / MCP releases — they do **not** touch EAS.

### Sentry Wiring on Mobile

- `@sentry/react-native/expo` config plugin in `apps/mobile/app.json:198-206` (`project: "mobile"`, `organization: "reintersect"`) — uploads source maps at EAS build time using `SENTRY_AUTH_TOKEN`.
- `metro.config.js:5` wraps `getSentryExpoConfig(projectDir)` from `@sentry/react-native/metro` for symbolication.
- `Sentry.init(sentryOptions)` runs at the top of `apps/mobile/app/_layout.tsx:38`; root layout is exported via `wrap(RootLayout)` for error boundaries. `sentryOptions` reads `process.env.EXPO_SENTRY_DSN` from `apps/mobile/lib/sentry.ts`.

### Expo MCP Tools (use these instead of guessing)

| Tool | When |
|---|---|
| `mcp_expo_search_documentation` / `mcp_expo_read_documentation` | Look up Expo / Expo Router / EAS docs before writing code |
| `mcp_expo_learn` (topic `expo-router`) | Get authoritative Expo Router primer |
| `mcp_expo_add_library` | Install Expo libraries (uses `expo install` + adds usage instructions) |
| `mcp_expo_workflow_{list,info,logs}` | Inspect EAS workflow runs |
| `mcp_expo_workflow_{create,validate,run,cancel}` | Author / dispatch EAS workflows |
| `mcp_expo_build_{list,info,logs}` | Inspect EAS builds (e.g. debug `ERRORED` status) |
| `mcp_expo_build_{run,submit,cancel}` | Trigger / submit / cancel EAS builds (`build_run` requires the connected GitHub repo) |
| `mcp_expo_testflight_{crashes,feedback}` | iOS TestFlight crash logs and screenshot feedback (use `bundleId: com.reintersect.mobile`) |

For all `appId`/`appFullName`-accepting tools: pass either `appId: db64070f-5257-4375-bff9-8463cc431832` or `appFullName: @reintersect/reintersect`.

## Git Conventions

- **Graphite first**: Prefer Graphite CLI (`gt`) over plain `git` wherever possible. Use `gt` for branch/stack management, commits, syncing, restacking, submitting PRs, and inspecting stacked changes.
- **Git fallback**: Drop down to plain `git` only when Graphite does not support the needed operation, when diagnosing low-level repository state, or when the user explicitly asks for a specific `git` command.
- **Conventional Commits** enforced via commitlint: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, etc.
- **Pre-commit hook**: `lint-staged` runs `biome lint --write` + `biome format --write` on staged files.
- **Interactive commit**: `pnpm commit` launches commitizen prompt.
- **Workspace references**: Use `workspace:*` for local packages, `catalog:` for shared dependency versions.

## Custom Biome Lint Rules

Custom GritQL plugins in `lints/` enforce Svelte-specific rules:
- `use-absolute-imports` — enforces `@/` path alias imports
- `no-svelte-hooks-in-derived` — no hooks inside `$derived`
- `no-svelte-hooks-in-effect` — no hooks inside `$effect`
- `no-svelte-hooks-outside-constructor` — hooks only in component init context
- `dont-fucking-async-in-onmount` — no async callbacks in `onMount`
