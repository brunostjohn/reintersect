<p align="center">
  <img src="icon.icon/Assets/asdasLogo.svg" width="80" alt="Reintersect Logo" />
</p>

<h1 align="center">Reintersect</h1>

## What is this?

This is the company monorepo. It contains _all_ of our code.

## Development flow

Before you submit a PR:

- If you changed the DB schema, make sure there are migrations and they apply correctly to your local database.
- PR against `dev`, not `main`. `main` is the production branch so if your PR breaks shit, it breaks it for everyone. Praise be to staging.

## How to get started

1. Install Corepack, Node.JS, Bun, and Docker (or OrbStack, if on macOS) on your machine (likely already on your work machine).
2. Run `corepack enable`.
3. Run `pnpm -w security:enable` to enable Socket's package-manager wrapper. This scans `pnpm install`, `pnpm add`, and `pnpm dlx` before they pull sketchy packages onto your machine.
4. In the project directory, run `pnpm -w infisical login` to get access to the secrets you'll _need_ to work in this repo.
5. Run `pnpm -w containers:reset` to start postgres, redis, and all that dev container shit.
6. Run `pnpm -w dev` to start _all_ the dev servers.
7. Good luck!

## Tools you might find useful

- Stripe CLI for forwarding webhooks.

## Repo structure

The main branch is the production branch. The moment your PR is merged into main, that shit goes to production. Be careful with it. The dev branch goes onto staging. The URL is:
https://dev.dashboard-internal.corp.reintersect.com

```
.
└── reintersect
    ├── .agents/ ─ agent skills and configuration
    ├── .claude/ ─ claude code settings
    ├── .cursor/ ─ cursor settings
    ├── .github/ ─ github actions and workflows
    ├── .husky/  ─ git hooks (commit linting, pre-commit checks)
    ├── apps/
    │   ├── backend/ ─ the main API server (Elysia + Effect)
    │   ├── background-jobs/ ─ background job workers (BullMQ)
    │   ├── dashboard/ ─ main SaaS app, bulk of the code is here (SvelteKit)
    │   ├── desktop/ ─ Electron wrapper for the SaaS app
    │   ├── landing/ ─ marketing site (SvelteKit)
    │   ├── mobile/ ─ React Native app
    │   └── motion-videos/ ─ Remotion video generation
    ├── packages/
    │   ├── database/ ─ Drizzle schema and database utilities
    │   ├── drizzle-prisma-generator/ ─ generates Drizzle schema from Prisma
    │   ├── effect/ ─ shared Effect services and utilities
    │   ├── effect-atom-svelte/ ─ Effect atoms for Svelte
    │   ├── emails/ ─ email templates (React Email)
    │   ├── frecency/ ─ frecency sorting algorithm
    │   ├── rivetkit-effect/ ─ RivetKit bindings for Effect
    │   ├── rivetkit-svelte/ ─ RivetKit bindings for Svelte
    │   ├── tiptap/ ─ TipTap editor extensions and utilities
    │   └── ui/ ─ shared UI components (Svelte)
    ├── config/
    │   ├── tailwind-config/ ─ shared Tailwind configuration
    │   └── typescript-config/ ─ shared TypeScript configurations
    ├── lints/ ─ custom GritQL lint rules for Biome
    └── turbo/ ─ Turborepo task generators
```

## PR flow

We use automated code review to catch issues early. Before requesting human review:

1. Run Cursor's Bugbot or Claude's GitHub bot on your PR to catch obvious issues.
2. Address any feedback from the bots before requesting human review.
3. **Reference the Linear ticket ID** in your PR title or description (e.g., `RIN-123`). This links everything together and keeps tracking clean.

**Nothing gets merged until all checks pass.** This means:

- All unit & E2E tests pass
- Type checks pass (`pnpm -w typecheck:ci`)
- Lints pass (`pnpm -w lint`)
- Build succeeds (`pnpm -w build`)

We can't afford to break shit anymore. The CI is the gatekeeper. If it fails, fix it before asking for review.

## Committing changes

After staging your changes, run:

```bash
pnpm -w commit
```

This will:

1. Run lints and formatters with autofix
2. Walk you through creating a conventional commit message

Conventional commits help everyone understand what happened in the repo at a glance. The format is `type(scope): description` (e.g., `feat(dashboard): add dark mode toggle`). The CLI will guide you through it.

## Claude Code

If you want a Claude subscription for Claude Code, hit up Bruno. We have a team plan.

## How we write code

Before writing any code, take a look at the existing codebase. It's a good idea to get a sense of the codebase and how it's structured. This will also give you a vibe for what conventions we use. It's okay to ask questions if you're not sure. It's also okay if you mess up. We're all learning.

### Use Turbo

Turborepo is our monorepo management tool. It's great and will cache outputs for you. It understands the dependencies between packages and will only run the necessary tasks. Avoid using `pnpm run` directly. Use `pnpm turbo` or scripts that use Turbo instead.

### Coding agents

Look, they're not all bad. But they're not good at everything either.

**Don't use them for:**

- Building new features from scratch
- Foundational architecture decisions
- Writing frameworks or core abstractions
- Anything where you need to deeply understand the "why"

**It's fine to use them for:**

- Refactors (especially boring mechanical ones)
- Menial shit that's tedious but straightforward
- Migrations (like updating imports across the codebase)
- Writing boilerplate you've written a thousand times
- Anything where you can quickly verify the output

The goal is to improve your output on boring shit so you have more energy for the interesting problems. Just don't let them write the interesting parts.

#### Useful coding agent tidbits

If you wanna use Firecrawl to have Claude read docs etc, run:
```
bun add -g firecrawl-cli
firecrawl login --browser
```

### Keep the codebase agent-friendly

Since we do use agents for some tasks, we should make sure the codebase is easy for them to work with:

- **Lean on the type system.** Strong types help agents understand what's expected. If a function takes `userId: string`, an agent can figure out what to pass. If it takes `any`, good luck.
- **Add skills for things we use.** The `.agents/skills/` directory contains documentation that agents can reference. If we use a library in a specific way, document it there.
- **Write things in an easy to comprehend way.** Clear variable names, small functions, obvious data flow. If a human would struggle to understand it, an agent definitely will.
- **Keep things explicit.** Avoid magic. Avoid implicit behavior. If something happens, it should be obvious why.

### Use the pnpm catalog

Dependency management in JavaScript is hell. Especially in monorepos where you can have thousands of dependencies in a terrifying tree. Inside `pnpm-workspace.yaml`, there is a `catalog:` section. This sets the versions of packages that are shared across the monorepo. This is a good way to ensure that we're using the same version of a package across the monorepo. If it's in more than one place, it should be in the catalog. To add something to the catalog, just add it to the `catalog:` section like so:

```yaml
catalog:
  elysia: ^1.1.19
```

You can then use it in `package.json` like this:

```json
"dependencies": {
  "elysia": "catalog:"
}
```

There are also **named catalogs** under the `catalogs:` key, for groups of packages that only work
as a matched set. Reference them with `catalog:<name>`:

```json
"dependencies": {
  "effect": "catalog:effect",
  "@effect/platform": "catalog:effect"
}
```

`effect` holds `effect`, every `@effect/*` package, `@effect-atom/*` and `effect-query` — they
peer-depend on each other, so a partial bump breaks the graph. `ai` and `react-native` work the
same way. Everything else belongs in the default catalog. See
`docs/reference/dependency-catalog.mdx`.

### Use exact package versions

When adding packages to the catalog, prefer exact versions (e.g., `1.2.3`) over ranges (e.g., `^1.2.3`) whenever possible. This prevents surprise breakages when a dependency releases a buggy patch. We control when we upgrade, not npm.

### Write modern code

Don't `pnpm install` JQuery. Don't `pnpm install` Bootstrap. Don't use `var`. Etc, etc. We're not using any of that shit. We're using modern tools and libraries.

### Fuck object oriented programming

Please avoid writing classes. Use DTOs and arrow functions. Only use a non-arrow function if you need to use `this`. Also, unless writing Svelte 5 reactive stores (or some other good engineering reason), don't write classes. This makes it much easier to model data flow and state without dealing with hundreds of layers of abstraction.

### Use arrow functions

Already mentioned, but it's worth repeating. Use arrow functions (whenever possible).

### Prefer const

Mutability should be the last resort. Only use `let` if you need to mutate a value in Svelte 5 state.

### Fuck a `while` or `for` loop

Prefer to use `Array.prototype.map`, `Array.prototype.filter`, `Array.prototype.reduce`, and `Array.prototype.find` over `while` or `for` loops. This applies to most situations (like using reduce or whatever). It's easier to read a method chain than a hell nested loop. It's only worth using loops in hot regions once they come up or if you're in a weird async situation. If you're not sure, use a method chain.

### Use TypeScript

This is an industry standard. Sometimes you will be tempted to use `any` or `unknown` but don't. Use `unknown` if you're not sure what the type is, and `any` if you're sure it's safe. For the rest, use actual types. Yes, even if it means generics. If you waste a lot of time fixing some type (hello `useEdenWebSocket`), don't be afraid to just use `any`. But be aware that we'll need to fix it later.

### Use Effect

Effect is our standard for writing backend code and complex logic. It's a functional programming library that gives us:

- **Type-safe error handling.** No more `try/catch` everywhere. Errors are part of the type signature, so you know exactly what can fail and handle it explicitly.
- **Dependency injection.** Services are declared as dependencies and provided at the edge. This makes testing trivial and keeps your code decoupled.
- **Composability.** Small functions compose into bigger functions. No inheritance hierarchies. No "AbstractFactoryBuilderManager" bullshit.
- **Structured concurrency.** Async code that's actually manageable. Interruption, timeouts, and resource cleanup that just works.

Effect re-exports better versions of standard library stuff. Use them:

```typescript
import { Array, Option, pipe, Effect } from "effect";

// Instead of array.map().filter().reduce()
const result = pipe(
  users,
  Array.map((u) => u.name),
  Array.filter((name) => name.startsWith("A")),
  Array.join(", ")
);

// Instead of nullable checks everywhere
const maybeUser = pipe(
  Option.fromNullable(users.find((u) => u.id === id)),
  Option.map((u) => u.name),
  Option.getOrElse(() => "Unknown")
);
```

The `packages/effect/` directory has our shared services (database, redis, email, etc.). Use them. Extend them. Don't reinvent them. There also are test fixtures in there so that you can easily write tests without writing the n-th reimplementation of the same shit.

### Don't write Svelte 4 components

These things are in the past now. Use Svelte 5. This means more work down the line refactoring old components out. Let's avoid that.

### Stick to the casing

We might change the casing of some files in the future because the web dev meta constantly changes. But for now, stick to the casing:

- `camelCase` for files, routes, variables, and basically everything else.
- `PascalCase` for types, classes, components, etc.
- `BIG_ASS_SNAKE_CASE` for env variables, shared constants, etc.

### Avoid writing code that is not needed

I mean that. If there's a library, use the library. If there's a wrapper in the codebase, use the wrapper. Your first instinct should be to find a commonality in the codebase and use that or extend it. Only write new code when there's a reason.

## Testing

We're writing tests now. Let's fucking go.

### E2E tests

Every critical user flow should have an E2E test. If a user can do something important (sign up, create a thing, pay for something), there should be a test that does that thing and verifies it worked. These live in `e2e/` directories and run with Playwright.

### Unit tests

Every critical code path should have unit tests. If a function does something important (calculates pricing, validates input, transforms data), it should have tests. These use Vitest.

**Within reason.** We're not asking you to test that a button renders. Test the stuff that matters. Test the stuff that would be embarrassing to break. Test the stuff that's hard/annoying to manually verify.

## Backend patterns

### Services

Backend services follow the Effect Service pattern. Define a service, implement it, compose it with layers:

```typescript
export class MyService extends Effect.Service<MyService>()("@reintersect/MyService", {
  effect: Effect.gen(function* () {
    const db = yield* Drizzle;
    return {
      doThing: (id: string) => Effect.gen(function* () {
        // implementation
      }),
    };
  }),
}) {}
```

### Errors

All errors use `Schema.TaggedError`. This makes them part of the type signature:

```typescript
export class NotFoundError extends Schema.TaggedError<NotFoundError>("NotFoundError")(
  "NotFoundError",
  { message: Schema.String },
  HttpApiSchema.annotations({ status: 404 }),
) {}
```

We're using the `Schema` one because they're easy to send over the wire. `Data.TaggedError` can't be serialised easily, so avoid them.

### API endpoints

APIs are defined declaratively using `@effect/platform` HttpApi:

```typescript
export const MyApi = HttpApiGroup.make("MyGroup")
  .add(
    HttpApiEndpoint.post("createThing", "/thing")
      .setPayload(CreateThingSchema)
      .addSuccess(ThingSchema)
      .addError(NotFoundError)
      .middleware(AuthMiddleware),
  );
```

### Middleware

Three auth middleware levels, each extending the previous:

1. **AuthMiddleware** - Basic session/user authentication
2. **OrgMiddleware** - Organization context
3. **PaidMiddleware** - Paid subscription verification

### Background jobs

Each background job has a definition and a handler. The definition (id, payload schema and worker
options) lives in `apps/background-jobs/src/jobDefinitions/` and must not import handler code, so
schedulers can load it cheaply:

```typescript
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SendMagicLinkEmailDefinition = defineJob({
  id: "send-magic-link-email",
  payload: Schema.Struct({
    email: Schema.String,
    url: Schema.String,
  }),
});
```

The handler lives in `apps/background-jobs/src/jobs/` and implements that definition:

```typescript
import { Resend } from "@reintersect/effect/services";
import { Effect } from "effect";
import { SendMagicLinkEmailDefinition } from "#jobDefinitions/sendMagicLinkEmail";
import { implementJob } from "#lib/jobs/index";

export const SendMagicLinkEmail = implementJob(SendMagicLinkEmailDefinition, {
  run: Effect.fn("SendMagicLinkEmailJob.run")(function* ({ email, url }) {
    const resend = yield* Resend;
    yield* resend.emails.send({
      from: "Reintersect <hello@reintersect.com>",
      to: email,
      subject: "Your login link",
      react: createMagicLinkEmail({ url }),
    });
  }),
});
```

Register the definition in `src/jobDefinitionsList.ts` and the handler in `src/jobsList.ts`.

Schedule jobs from backend code:

```typescript
const schedule = yield* BackgroundJobs;
yield* schedule("send-magic-link-email", {
  payload: { email, url },
  idempotencyKey: uniqueId,
});
```

## Database

### Schema source of truth

Prisma schema is the source of truth. It generates:

1. Prisma Client (traditional ORM)
2. Drizzle schema (via custom generator)
3. Zero schema (real-time sync)

After changing the schema, run `pnpm codegen` to regenerate everything.

### Prisma vs Drizzle

We use both:

- **Drizzle** for hot codepaths. It's fast and compiles to minimal SQL. Use it when performance matters.
- **Prisma** for everything else. It's more ergonomic, has better relations handling, and is easier to write complex queries with.

When in doubt, start with Prisma. Move to Drizzle if you hit performance issues.

### Migrations

Generate migrations with Prisma, verify they apply locally before PR.

## How we move data

We have three ways to move data between client and server. Use them in this order of preference:

### 1. Zero (first choice)

Zero is a local-first sync engine. Data lives on the client and syncs in the background. This gives you instant reads, optimistic mutations, offline support, and reactive queries that update automatically. It's the best UX you can give a user -- everything feels instant because it is.

Use Zero for anything that fits its model: reading data, writing data, real-time updates. This covers the vast majority of what the app does.

Queries are defined in `apps/backend/src/queries/` using `defineQuery` with Effect Schema:

```typescript
import { Schema } from "effect";
import { defineQuery } from "@/zero/effect/query";

export const postQueries = {
  thisPost: defineQuery(
    Schema.Struct({ memberId: Schema.String, postId: Schema.String }),
    ({ args: { memberId, postId } }) =>
      builder.teamMessageBoardPost
        .where("id", "=", postId)
        .related("author", (q) => q.related("user").one())
        .one(),
  ),
};
```

Use `useZeroQuery` in Svelte components for reactive data:

```typescript
const postsQuery = useZeroQuery((ctx) =>
  queries.circles.postsInCircle({ memberId: ctx.memberId, circleSlug: slug })
);
```

Mutations have a client/server split. Client mutations run optimistically, server mutations add side effects:

```typescript
// Client mutation (apps/backend/src/mutations/client/)
export const postClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({ title: Schema.Unknown, content: Schema.Unknown, teamSlug: Schema.String, id: Schema.String }),
    Effect.fn("post.create.client")(function* ({ args, ctx: { memberId } }) {
      const tx = yield* TransactionService;
      yield* tx.mutate.teamMessageBoardPost.insert({ ... });
    }),
  ),
};

// Server mutation (apps/backend/src/mutations/server/)
export const postServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({ ... }),
    Effect.fn("post.create.server")(function* ({ args, ctx }) {
      yield* postClientMutators.create.effect({ args, ctx }); // Run client logic
      yield* posthog.capture({ ... }); // Analytics
      yield* schedule("create-ai-summary", { ... }); // Background job
    }),
  ),
};
```

Use mutations in components with `useZero`:

```typescript
const z = useZero();
z.mutate(mutators.post.create({ title, content, teamSlug, id }));
```

### 2. Effect RPC (second choice)

Some things don't fit Zero's sync model. Maybe you need to call an external service, compute something server-side, stream data over a WebSocket, or the operation doesn't map cleanly to a CRUD mutation. For these, use Effect RPC.

RPC gives you typed, schema-validated procedure calls with full error typing. The DX is excellent -- you define the RPC once and get a type-safe client for free. It's just not as instant as Zero because it's a network round-trip.

RPCs are defined in `apps/backend/src/rpc.ts`:

```typescript
export class MemberRPC extends RpcGroup.make("MemberRPC")(
  Rpc.make("GetAllTokens", {
    success: Schema.Struct({ ... }),
    error: NotFoundError,
  }).middleware(OrgRpcMiddleware),
) {}
```

Consumed on the frontend with TanStack Query:

```typescript
import { createQuery } from "@tanstack/svelte-query";
import { eq, PostRPCClient } from "$lib/effect";

const query = createQuery(() =>
  eq.queryOptions({
    queryKey: ["posts", postId],
    queryFn: Effect.fnUntraced(function* () {
      const client = yield* PostRPCClient;
      return yield* client.GetPost({ postId });
    }),
  }),
);
```

WebSocket streaming (e.g., notifications) also uses RPC:

```typescript
const [events, startSubscription] = useAtom(notificationSubscriptionAtom);
onMount(() => startSubscription());
```

### 3. Effect HTTP API (last resort)

Some things are genuinely hard to do with RPC. File uploads, multipart form data, serving binary assets, redirects -- these are inherently HTTP concepts. For those, use the Effect HTTP API.

The HTTP API is declaratively defined in `apps/backend/src/api.ts` with typed schemas for requests, responses, and errors. It's powerful, but it's the most ceremony and the worst UX (loading spinners, no optimistic updates, no offline).

```typescript
export const WorkspaceApi = HttpApiGroup.make("Workspaces")
  .add(
    HttpApiEndpoint.patch("updateImage", "/workspace/image")
      .setPayload(HttpApiSchema.Multipart(
        Schema.Struct({ file: Multipart.FilesSchema })
      ))
      .addSuccess(Schema.Struct({ url: Schema.String }))
      .middleware(AuthMiddleware),
  );
```

### TL;DR

| Approach | When to use | UX |
|---|---|---|
| **Zero** | Reading/writing data, real-time, anything that fits sync | Instant, offline-capable, reactive |
| **Effect RPC** | Server-side logic, external services, WebSocket streams | Fast, type-safe, requires network |
| **Effect HTTP API** | File uploads, binary data, redirects, inherently HTTP things | Standard request/response |

This ordering gives you the best UX and DX. Start with Zero. Fall back to RPC. Use HTTP only when you have to.

## Frontend patterns

### No SSR

The dashboard is a pure SPA (`ssr = false`). Don't expect server-side rendering. (Only landing SSRs).

### Auth context

`AuthGuard.svelte` wraps authenticated routes and provides auth context with `memberId`, `orgId`, `userId`, and tokens.

## Gotchas

- **Infisical for secrets** - Run `pnpm infisical login` before dev
- **Catalog deps** - All shared deps must use `catalog:` in package.json, or `catalog:effect` / `catalog:ai` / `catalog:react-native` for the named catalogs
- **Codegen after schema changes** - Run `pnpm codegen`, but Turbo should also just do that for you.
- **Branch strategy** - `dev` -> staging, `main` -> production (immediate deploy)
- **Special test ports** - Playwright uses ports 5177, 3007, 4747

## Things we know we're fucking up and are okay with doing badly until there's time to fix them

### Tailwind

We're using Tailwind 3. Tailwind 4 is out now. It's a big change we don't have the time for. For now. It'll be a fun month fixing it.
