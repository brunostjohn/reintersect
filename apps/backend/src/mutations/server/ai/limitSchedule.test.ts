import type { LimitScheduleArgsSchema } from "@reintersect/zero/mutations";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_USER_ID, ModelProvider, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { aiServerMutators } from "#mutations/server/ai/index";

const baseArgs = {
  enabled: true,
  resetMinute: 660,
  weekdays: [1, 2, 3, 4, 5],
  providers: [ModelProvider.OpenAICodex],
  timeZone: "Europe/Dublin",
};

type LimitScheduleArgs = typeof LimitScheduleArgsSchema.Type;

const setLimitSchedule = (args: LimitScheduleArgs) =>
  runMutator(aiServerMutators.setLimitSchedule, { args, ctx: BRUNO_CTX });

const capturedChanges = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  Effect.map(getCapturedEvents, (events) =>
    events
      .filter(({ event }) => event === "model_limit_schedule_changed")
      .map(({ properties }) => properties?.change),
  ),
);

describe("[zero.server] ai.setLimitSchedule", () => {
  it.effect(
    "captures enabled with the deduped schedule when it is first switched on",
    Effect.fn(
      function* () {
        const posthog = yield* PosthogTest;

        yield* setLimitSchedule({
          ...baseArgs,
          weekdays: [5, 1, 2, 3, 4, 1],
          providers: [
            ModelProvider.OpenAICodex,
            ModelProvider.AnthropicClaudeCode,
            ModelProvider.OpenAICodex,
          ],
        });

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual(["model_limit_schedule_changed"]);
        expect(captures[0]).toMatchObject({
          distinctId: BRUNO_USER_ID,
          properties: {
            change: "enabled",
            reset_minute: 660,
            weekday_count: 5,
            model_providers: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          },
        });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "captures disabled when an enabled schedule is switched off",
    Effect.fn(
      function* () {
        yield* setLimitSchedule(baseArgs);
        yield* setLimitSchedule({ ...baseArgs, enabled: false });

        expect(yield* capturedChanges).toEqual(["enabled", "disabled"]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "captures updated only when an enabled schedule's time, days or accounts change",
    Effect.fn(
      function* () {
        yield* setLimitSchedule(baseArgs);
        yield* setLimitSchedule({
          ...baseArgs,
          weekdays: [5, 4, 3, 2, 1],
          timeZone: "America/New_York",
        });
        yield* setLimitSchedule({ ...baseArgs, resetMinute: 540 });
        yield* setLimitSchedule({ ...baseArgs, resetMinute: 540, weekdays: [1] });
        yield* setLimitSchedule({
          ...baseArgs,
          resetMinute: 540,
          weekdays: [1],
          providers: [ModelProvider.AnthropicClaudeCode],
        });

        expect(yield* capturedChanges).toEqual(["enabled", "updated", "updated", "updated"]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "captures nothing while the schedule stays off or when the zone is rejected",
    Effect.fn(
      function* () {
        yield* setLimitSchedule({ ...baseArgs, enabled: false });
        yield* setLimitSchedule({ ...baseArgs, enabled: false, resetMinute: 540 });

        const rejected = yield* setLimitSchedule({
          ...baseArgs,
          timeZone: "Mars/Olympus_Mons",
        }).pipe(Effect.exit);

        expect(Exit.isFailure(rejected)).toBe(true);
        expect(yield* capturedChanges).toEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "defers the capture until the schedule write commits",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const capturedInsideTransaction = yield* runInServerTransaction(
          aiServerMutators.setLimitSchedule
            .effect({ args: baseArgs, ctx: BRUNO_CTX })
            .pipe(Effect.zipRight(capturedChanges)),
        );

        expect(capturedInsideTransaction).toEqual([]);
        expect(yield* capturedChanges).toEqual(["enabled"]);
        expect(
          yield* db.modelLimitSchedule.count({ where: { userId: BRUNO_USER_ID, enabled: true } }),
        ).toBe(1);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
