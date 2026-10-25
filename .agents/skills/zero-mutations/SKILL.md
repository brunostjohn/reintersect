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
- Write turn state, post counts, circle heads, read state and presence only through the helpers in `mutations/turnState.ts` and `mutations/circleState.ts`, exported from `@reintersect/zero/mutations`, never to a `legacy*` field: `updateConversationState`, `adjustPostCounts` (pass `appEventDelta` only for an app event), `advanceTeamHead` and `advanceReadState` for watermarks that only move forward, `adjustTeamHeadCounters` for the circle counters, `update*` for a retreat, a reset, a set-if-null or provisioning, and `ensure*` on first touch. A creation site inserts the parent with the matching `LEGACY_*_INSERT_DEFAULTS`, then its side row; a circle always gets a `TeamHead` with its `createdAt`, or it is missing from Discover. See "Write fan-out" in `docs/architecture/zero.mdx`.
- Skip no-op writes. Before updating a row other rows join to (a card, a Team watermark, a feed event, a read marker), compare with the stored value and write only when it changes or advances (`advancesActivity`); a write that changes nothing still re-pushes every joined row.
- Write a sort key that has to stay on a shared row at most once per action, or throttle it. Never move a hot column back onto a row many rows point at; the fan-out guard tests in `packages/zero/src/queries` check the read side, so add a test asserting the skipped write (an unchanged `ctid` or row) next to the mutator.
- When an edit can invalidate rows derived from the edited content, remap those rows in the same client effect, as `post.edit` and `comment.edit` do for reaction anchors through `remapReactionAnchors` in `src/mutations/reactionAnchors.ts`.
- The server override replays the client effect, so it inherits the remap in its own transaction; do not duplicate it in the backend.
- Remap only rows whose derived value changed, and leave rows that no longer resolve untouched.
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

Declare the mutation once with `useZeroMutation` from `$lib/components/zero`; call sites stay bare:

```ts
const rename = useZeroMutation(() => ({
  mutator: mutators.article.rename,
  errorMessage: "Couldn’t rename the conversation",
  onMutate: () => ({ previousTitle: title }),
  onServerFailure: (_failure, _args, { previousTitle }) => {
    title = previousTitle;
  },
}));

void rename.mutate({ id, title });
```

- Optimistic settlement is the default: `mutate(args)` and `isPending` follow the client phase plus
  `onSuccess` while the lifecycle keeps observing the server result. Use
  `settlement: "authoritative"` when success must wait for server acceptance (destructive confirms,
  navigation gated on the authoritative row); `onServerFailure` and `onServerSettled` are type
  errors there.
- Never wrap `mutate` in `try/catch` or attach `server.catch`. Every structured failure reaches
  Sentry and the toast notifier exactly once through the provider reporter and the dashboard
  notifier. `errorMessage` opts into the production toast; omitting it keeps a background mutation
  quiet in production while development still shows a diagnostic toast. A definition whose
  `onError` shows its own message sets `notifyError: false` so no toast doubles it; the reporter
  still receives the failure.
- `onServerFailure(failure, args, context)` handles late server rejection of an optimistic
  mutation (rollback, recovery). `onServerSettled(outcome, args, context)` observes every server
  outcome as a discriminated `ZeroMutationServerOutcome` and runs after `onServerFailure`; reach
  for it only when the success branch also acts. A throwing `onServerFailure` is contained and
  reported as a lifecycle defect, so it never suppresses `onServerSettled`.
- `onMutate` runs before the raw mutation and returns invocation context threaded into
  `onSuccess`, `onError`, `onServerFailure`, and `onServerSettled`.
- When one declaration serves many list rows, add `key: (args) => args.rowId` and read
  `mutation.isPendingFor(rowId)` in the row template instead of per-row pending state.
- `useZeroMutation` requires component initialization. Module-level or detached flows (queues,
  browser `Notification` handlers) use `z.mutateRaw(request)` and inspect each resolved result's
  `type` discriminant themselves.
- `z.mutate` and `z.mutateRaw` throw once the Zero client is torn down, so a mutation is never
  silently dropped. A closure that can outlive the client — a browser `Notification` handler, a
  `pagehide` or `visibilitychange` flush, a timer — calls `z.tryMutate(request)`, which returns
  `undefined` instead of throwing. Handle that `undefined` deliberately: skip the write when the
  state reconciles on next load, or restore the work for retry when it must not be lost.
- Zero synchronization updates subscribed queries without a manual cache refresh; never refetch or
  invalidate after a mutation.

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
