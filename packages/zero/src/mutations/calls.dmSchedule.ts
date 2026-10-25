import { TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Schema, Struct } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";
import { ScheduleDmCallArgsSchema, scheduleDmCall } from "#mutations/dmExtras/agentCall";
import { requireActiveMember } from "#mutations/people";

export const ScheduleDmArgsSchema = Schema.Struct(
  Struct.omit(ScheduleDmCallArgsSchema.fields, "shareToken"),
);

export const callDmScheduleClientMutators = {
  scheduleDm: defineEffectMutator(
    ScheduleDmArgsSchema,
    Effect.fn("call.scheduleDm.client")(function* ({ args: { callId, ...restArgs }, ctx }) {
      const tx = yield* TransactionService;

      yield* requireActiveMember(ctx);

      const existing = yield* tx.run(builder.call.where("id", "=", callId).one());

      if (
        existing !== undefined &&
        (existing.organizationId !== ctx.orgId || existing.createdById !== ctx.memberId)
      ) {
        return yield* new InvalidArgumentException({
          message: "That call id is already taken",
          argumentName: "callId",
        });
      }

      return yield* scheduleDmCall.effect({
        args: { callId, shareToken: callId, ...restArgs },
        ctx,
      });
    }),
  ),
};
