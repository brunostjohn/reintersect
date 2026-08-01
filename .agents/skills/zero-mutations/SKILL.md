---
name: zero-mutations
description: Reintersect Zero mutation conventions. Use when creating, changing, reviewing, testing, or debugging optimistic mutators in packages/zero, backend server overrides, post-commit effects, or Svelte mutation handling.
---

# Zero Mutations

Zero mutations have two layers: a deterministic optimistic mutation shared through `packages/zero`, and an optional backend override for trusted validation and post-commit effects.

## Ownership

| Concern | Current source |
| --- | --- |
| Optimistic mutators | `packages/zero/src/mutations` |
| Effect adapter | `@reintersect/zero/effect/client` |
| Client registration | `packages/zero/src/mutations/index.ts` |
| Server overrides | `apps/backend/src/mutations/server` |
| Server registration | `apps/backend/src/mutations/server/index.ts` |
| Dashboard mutation contract | `mutators` from `@reintersect/zero` |

Client and server definitions must retain the same resource/action shape and compatible argument schema. The backend registers its object as overrides of the shared client mutators.

## Optimistic mutation

Use a named `Effect.fn`, `TransactionService`, and `Clock`. Keep the body deterministic and limited to Zero reads and writes.

```ts
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "@/builder";
import { defineEffectMutator } from "@/effect/client";

export const articleClientMutators = {
  rename: defineEffectMutator(
    Schema.Struct({ id: Cuid2Schema, title: Schema.Trim.pipe(Schema.nonEmptyString()) }),
    Effect.fn("article.rename.client")(function* ({ args: { id, title }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          builder.teamMessageBoardPost
            .where("id", "=", id)
            .where("authorId", "=", ctx.memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPost.update({ id, title, updatedAt: now });
    }),
  ),
};
```

Rules:

- Validate arguments with Effect Schema at the definition boundary.
- Derive authorization identity from `ctx`, never from `args`.
- Use `tx.run(...)` and `tx.mutate.<table>...`; do not call Prisma or external services.
- Convert nullable `.one()` results through `Option.fromNullable` in the effect pipeline.
- Acquire time through `Clock`; do not introduce ambient wall-clock calls.
- Pass caller-created IDs or other replay-sensitive inputs in `args` rather than generating them inside the mutator.
- Use Effect `Array`, `HashMap`, `HashSet`, `Option`, `Order`, and `pipe` for collection work.
- Do not manually refetch or invalidate Zero data after a mutation.
- Keep every resource action and resource-specific helper in its owning static mutator module, analogous to one static HTTP resource group. Zero resource modules are exempt from the normal line-count target when co-location keeps the resource searchable; split only when code belongs to another domain or is reused across resources.

Register the resource in `packages/zero/src/mutations/index.ts`, then export it through the existing `clientMutators`/`mutators` contract.

## Server override

The backend override performs trusted validation, invokes the shared client effect for database behavior, and defers external effects until the transaction commits.

```ts
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { articleClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const articleServerMutators = {
  rename: defineServerEffectMutator(
    Schema.Struct({ id: Cuid2Schema, title: Schema.Trim.pipe(Schema.nonEmptyString()) }),
    Effect.fn("article.rename.server")(function* ({
      args: { id, title, ...restArgs },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      yield* articleClientMutators.rename.effect({
        args: { id, title, ...restArgs },
        ctx,
      });

      const article = yield* tx
        .run(builder.teamMessageBoardPost.where("id", "=", id).one())
        .pipe(Effect.andThen(Option.fromNullable));

      const session = analytics.sessionFromCtx(ctx, { circleId: article.teamId });

      yield* defer(
        session.capture("conversation_renamed", {
          conversation_id: article.id,
        }),
      );
    }),
  ),
};
```

Rules:

- Keep authoritative authorization and domain validation in the server override.
- When an override consumes individual mutation fields, destructure them at the handler boundary,
  for example
  `({ args: { id, isRead, ...restArgs }, ctx })`, and explicitly reconstruct
  `{ id, isRead, ...restArgs }` when forwarding to the shared client effect. Do not repeatedly read
  `args.foo` or forward an opaque object after consuming part of it. A true untouched pass-through
  does not need gratuitous destructuring.
- Reuse `clientMutators.<resource>.<action>.effect({ args, ctx })` for the transactional write.
- Register irreversible external work with `defer(...)`. The Zero service flushes deferred effects only after commit.
- Never perform notifications, analytics, indexing, storage changes, or job publication inside the database transaction.
- Deferred failures are observable post-commit failures; they cannot roll back the committed mutation.
- Keep service acquisition together, then leave a blank line before operational yields.
- Register the override statically in `apps/backend/src/mutations/server/index.ts`.

When a deferred job should run only for one mutation outcome, compose the condition in the Effect
pipeline instead of branching around the scheduling Effect:

```ts
yield* schedule("job-id", {
  payload,
}).pipe(
  defer,
  Effect.when(() => shouldSchedule),
);
```

Keep `defer` before `Effect.when` so the selected scheduling Effect retains post-commit ownership.

## Dashboard handling

Call the registered mutation through the contextual Zero client:

```ts
const { server } = z.mutate(mutators.article.rename({ id, title }));
const result = await server.catch((error) => ({ type: "error" as const, error }));

if (result.type === "error") {
  // Present the failure and keep local input recoverable.
  return;
}
```

Mutation results are discriminated by `type`; inspect the discriminant rather than treating every resolved promise as success. Use the client result only when the UI must wait for the optimistic transaction, and use the server result when authoritative acceptance matters. Zero synchronization updates subscribed queries without a manual cache refresh.

## Tests

Use the current two-argument helper:

```ts
const result = yield* runMutator(articleClientMutators.rename, {
  args: { id, title: "New title" },
  ctx: { memberId, orgId, userId },
}).pipe(Effect.exit);

expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);
```

- Client tests import `runMutator` and `createAllDbsLayer` from `@reintersect/zero/test`.
- Backend tests import the reexported helper and `createServerTestLayer` from `@/__test__`.
- Assert Effect exits with `Equal.equals` when domain errors implement Effect equality.
- Cover optimistic writes, server-only rejection, cross-member/workspace access, commit behavior, and deferred-effect scheduling.
- Run focused tests plus `pnpm --filter @reintersect/zero typecheck` and the backend typecheck.
