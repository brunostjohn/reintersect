import { describe, expect, it } from "@effect/vitest";
import { BRUNO_USER_ID, FABIA_USER_ID, ModelProvider, PrismaService } from "@reintersect/database";
import { nextWarmup } from "@reintersect/effect/clientUtils";
import { Effect, Equal, Exit, Option } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { InvalidArgumentException } from "#effect/errors";
import { aiClientMutators } from "#mutations/index";

interface StoredSchedule {
  readonly resetMinute: number;
  readonly weekdays: ReadonlyArray<number>;
  readonly timeZone: string;
  readonly updatedAt: Date;
}

const expectedSendAt = ({ resetMinute, weekdays, timeZone, updatedAt }: StoredSchedule) =>
  Option.getOrThrow(nextWarmup({ resetMinute, weekdays, timeZone, after: updatedAt })).sendAt;

const findSchedule = (userId: string) =>
  Effect.flatMap(PrismaService, (db) => db.modelLimitSchedule.findUnique({ where: { userId } }));

describe("[zero.client] ai.setLimitSchedule", () => {
  it.effect(
    "inserts then updates the caller's schedule with sorted, unique days and accounts",
    Effect.fn(
      function* () {
        yield* runMutator(aiClientMutators.setLimitSchedule, {
          args: {
            enabled: true,
            resetMinute: 660,
            weekdays: [5, 1, 3, 1],
            providers: [
              ModelProvider.OpenAICodex,
              ModelProvider.AnthropicClaudeCode,
              ModelProvider.OpenAICodex,
            ],
            timeZone: "Europe/Dublin",
          },
          ctx: BRUNO_CTX,
        });
        const inserted = yield* findSchedule(BRUNO_USER_ID).pipe(
          Effect.andThen(Option.fromNullable),
        );

        expect(inserted).toMatchObject({
          enabled: true,
          resetMinute: 660,
          weekdays: [1, 3, 5],
          providers: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
          timeZone: "Europe/Dublin",
        });
        expect(inserted.nextRunAt).toEqual(expectedSendAt(inserted));
        expect(inserted.createdAt).toEqual(inserted.updatedAt);

        yield* runMutator(aiClientMutators.setLimitSchedule, {
          args: {
            enabled: true,
            resetMinute: 540,
            weekdays: [2],
            providers: [ModelProvider.OpenAICodex],
            timeZone: "America/New_York",
          },
          ctx: BRUNO_CTX,
        });
        const updated = yield* findSchedule(BRUNO_USER_ID).pipe(
          Effect.andThen(Option.fromNullable),
        );

        expect(updated).toMatchObject({
          enabled: true,
          resetMinute: 540,
          weekdays: [2],
          providers: [ModelProvider.OpenAICodex],
          timeZone: "America/New_York",
          createdAt: inserted.createdAt,
        });
        expect(updated.nextRunAt).toEqual(expectedSendAt(updated));
        expect(yield* findSchedule(FABIA_USER_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "clears the next send when the schedule is off",
    Effect.fn(
      function* () {
        yield* runMutator(aiClientMutators.setLimitSchedule, {
          args: {
            enabled: true,
            resetMinute: 660,
            weekdays: [1, 2, 3, 4, 5],
            providers: [ModelProvider.AnthropicClaudeCode],
            timeZone: "Europe/Dublin",
          },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(aiClientMutators.setLimitSchedule, {
          args: {
            enabled: false,
            resetMinute: 660,
            weekdays: [1, 2, 3, 4, 5],
            providers: [ModelProvider.AnthropicClaudeCode],
            timeZone: "Europe/Dublin",
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* findSchedule(BRUNO_USER_ID)).toMatchObject({
          enabled: false,
          nextRunAt: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects an unknown time zone without writing",
    Effect.fn(
      function* () {
        const result = yield* runMutator(aiClientMutators.setLimitSchedule, {
          args: {
            enabled: true,
            resetMinute: 660,
            weekdays: [1],
            providers: [ModelProvider.OpenAICodex],
            timeZone: "Mars/Olympus_Mons",
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                argumentName: "timeZone",
                message: "Time zone is not recognised",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* findSchedule(BRUNO_USER_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
