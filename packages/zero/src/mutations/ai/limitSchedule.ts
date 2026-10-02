import { TransactionService } from "@reintersect/effect/clientServices";
import { nextWarmup } from "@reintersect/effect/clientUtils";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Order, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { InvalidArgumentException } from "#effect/errors";
import { TimeZoneSchema } from "#mutations/member";

export const LimitScheduleArgsSchema = Schema.Struct({
  enabled: Schema.Boolean,
  resetMinute: Schema.Int.pipe(Schema.between(0, 1380), Schema.multipleOf(60)),
  weekdays: Schema.Array(Schema.Int.pipe(Schema.between(0, 6))).pipe(Schema.minItems(1)),
  providers: Schema.Array(ModelProviderSchema).pipe(Schema.minItems(1)),
  timeZone: TimeZoneSchema,
});

export const aiLimitScheduleClientMutators = {
  setLimitSchedule: defineEffectMutator(
    LimitScheduleArgsSchema,
    Effect.fn("ai.setLimitSchedule.client")(function* ({
      args: { enabled, resetMinute, weekdays, providers, timeZone },
      ctx: { userId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const uniqueWeekdays = Array.dedupe(Array.sort(weekdays, Order.number));
      const uniqueProviders = Array.dedupe(Array.sort(providers, Order.string));
      const occurrence = yield* Option.match(
        nextWarmup({ resetMinute, weekdays: uniqueWeekdays, timeZone, after: new Date(now) }),
        {
          onNone: () =>
            Effect.fail(
              new InvalidArgumentException({
                argumentName: "timeZone",
                message: "Time zone is not recognised",
              }),
            ),
          onSome: Effect.succeed,
        },
      );

      const existing = yield* tx
        .run(builder.modelLimitSchedule.where("userId", "=", userId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* tx.mutate.modelLimitSchedule.upsert({
        userId,
        enabled,
        resetMinute,
        weekdays: uniqueWeekdays,
        providers: uniqueProviders,
        timeZone,
        nextRunAt: enabled ? occurrence.sendAt.getTime() : null,
        createdAt: Option.match(existing, {
          onNone: () => now,
          onSome: ({ createdAt }) => createdAt,
        }),
        updatedAt: now,
      });
    }),
  ),
};
