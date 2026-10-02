import { TransactionService } from "@reintersect/effect/clientServices";
import {
  AnalyticsService,
  type ModelLimitScheduleAnalyticsChange,
} from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { aiClientMutators, LimitScheduleArgsSchema } from "@reintersect/zero/mutations";
import { Effect, Equal, HashSet, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

interface LimitScheduleSnapshot {
  readonly enabled: boolean;
  readonly resetMinute: number;
  readonly weekdays: ReadonlyArray<number>;
  readonly providers: ReadonlyArray<string>;
}

const sameMembers = <A>(left: ReadonlyArray<A>, right: ReadonlyArray<A>) =>
  Equal.equals(HashSet.fromIterable(left), HashSet.fromIterable(right));

const limitScheduleChange = (
  previous: Option.Option<LimitScheduleSnapshot>,
  next: LimitScheduleSnapshot,
): Option.Option<ModelLimitScheduleAnalyticsChange> => {
  const enabledBefore = Option.filter(previous, ({ enabled }) => enabled);

  if (Option.isNone(enabledBefore)) return next.enabled ? Option.some("enabled") : Option.none();
  if (!next.enabled) return Option.some("disabled");

  const before = enabledBefore.value;
  const changed =
    before.resetMinute !== next.resetMinute ||
    !sameMembers(before.weekdays, next.weekdays) ||
    !sameMembers(before.providers, next.providers);

  return changed ? Option.some("updated") : Option.none();
};

export const aiLimitScheduleServerMutators = {
  setLimitSchedule: defineServerEffectMutator(
    LimitScheduleArgsSchema,
    Effect.fn("ai.setLimitSchedule.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;
      const tx = yield* TransactionService;

      const previous = yield* tx
        .run(builder.modelLimitSchedule.where("userId", "=", ctx.userId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* aiClientMutators.setLimitSchedule.effect({ args, ctx });

      const next = yield* tx
        .run(builder.modelLimitSchedule.where("userId", "=", ctx.userId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* Option.match(limitScheduleChange(previous, next), {
        onNone: () => Effect.void,
        onSome: (change) =>
          defer(
            analytics.sessionFromCtx(ctx).capture("model_limit_schedule_changed", {
              change,
              reset_minute: next.resetMinute,
              weekday_count: next.weekdays.length,
              model_providers: next.providers,
            }),
          ),
      });
    }),
  ),
};
