import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

export const DismissAppInvocationArgsSchema = Schema.Struct({ invocationId: Schema.String });

export const appInvocationClientMutators = {
  dismiss: defineEffectMutator(
    DismissAppInvocationArgsSchema,
    Effect.fn("appInvocation.dismiss.client")(function* ({ args: { invocationId }, ctx }) {
      const tx = yield* TransactionService;

      const invocation = yield* tx
        .run(
          builder.appInvocation
            .where("id", "=", invocationId)
            .where("organizationId", "=", ctx.orgId)
            .where("invokerMemberId", "=", ctx.memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.appInvocation.update({ id: invocation.id, dismissedAt: now });
    }),
  ),
};
