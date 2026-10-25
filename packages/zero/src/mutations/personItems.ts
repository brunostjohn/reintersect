import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { requireActiveMember } from "#mutations/people";
import { readableExternalWait } from "#queries/externalWaits";
import { readablePersonPromise } from "#queries/persons";

export const ManualPersonItemResolutionSchema = Schema.Literal("manual", "dismissed");
export type ManualPersonItemResolution = typeof ManualPersonItemResolutionSchema.Type;

export const ResolveExternalWaitArgsSchema = Schema.Struct({
  id: Schema.String,
  resolution: ManualPersonItemResolutionSchema,
});

export const ResolvePersonPromiseArgsSchema = Schema.Struct({
  id: Schema.String,
  resolution: ManualPersonItemResolutionSchema,
});

const PROMISE_STATUS_FOR = { manual: "kept", dismissed: "dropped" } as const;

export const conversationClientMutators = {
  resolveExternalWait: defineEffectMutator(
    ResolveExternalWaitArgsSchema,
    Effect.fn("conversation.resolveExternalWait.client")(function* ({
      args: { id, resolution },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireActiveMember(ctx);

      const wait = yield* tx
        .run(readableExternalWait(ctx)(builder.conversationExternalWait.where("id", "=", id)).one())
        .pipe(Effect.andThen(Option.fromNullable));

      if (wait.resolvedAt !== null) return { changed: false, teamId: wait.teamId };

      yield* tx.mutate.conversationExternalWait.update({
        id,
        resolvedAt: now,
        resolvedById: ctx.memberId,
        resolution,
        updatedAt: now,
      });

      return { changed: true, teamId: wait.teamId };
    }),
  ),
};

export const personPromiseClientMutators = {
  resolve: defineEffectMutator(
    ResolvePersonPromiseArgsSchema,
    Effect.fn("personPromise.resolve.client")(function* ({ args: { id, resolution }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* requireActiveMember(ctx);

      const promise = yield* tx
        .run(readablePersonPromise(ctx)(builder.personPromise.where("id", "=", id)).one())
        .pipe(Effect.andThen(Option.fromNullable));

      if (promise.status !== "open") return { changed: false, teamId: promise.teamId };

      yield* tx.mutate.personPromise.update({
        id,
        status: PROMISE_STATUS_FOR[resolution],
        resolvedAt: now,
        resolvedById: ctx.memberId,
        resolution,
        updatedAt: now,
      });

      return { changed: true, teamId: promise.teamId };
    }),
  ),
};
