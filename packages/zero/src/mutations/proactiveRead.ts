import { TransactionService } from "@reintersect/effect/clientServices";
import { ProactiveReadSourceSchema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

export const PROACTIVE_READ_KEY_MAX_LENGTH = 200;

export const SetProactiveReadArgsSchema = Schema.Struct({
  source: ProactiveReadSourceSchema,
  key: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(PROACTIVE_READ_KEY_MAX_LENGTH)),
  enabled: Schema.Boolean,
});

export const proactiveReadClientMutators = {
  set: defineEffectMutator(
    SetProactiveReadArgsSchema,
    Effect.fn("proactiveRead.set.client")(function* ({ args: { source, key, enabled }, ctx }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx
        .run(
          builder.memberProactiveReadGrant
            .where("memberId", "=", ctx.memberId)
            .where("source", "=", source)
            .where("key", "=", key)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));
      const changed = Option.exists(existing, (grant) => grant.enabled) !== enabled;

      yield* Option.match(existing, {
        onNone: () =>
          tx.mutate.memberProactiveReadGrant.insert({
            memberId: ctx.memberId,
            organizationId: ctx.orgId,
            source,
            key,
            enabled,
            createdAt: now,
            updatedAt: now,
          }),
        onSome: () =>
          tx.mutate.memberProactiveReadGrant.update({
            memberId: ctx.memberId,
            source,
            key,
            enabled,
            updatedAt: now,
          }),
      }).pipe(Effect.when(() => changed));

      return { source, key, enabled, changed };
    }),
  ),
};
