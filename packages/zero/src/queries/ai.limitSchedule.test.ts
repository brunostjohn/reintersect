import { describe, expect, it } from "@effect/vitest";
import { BRUNO_USER_ID, FABIA_USER_ID, ModelProvider, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
import { aiQueries } from "#queries/ai";

const seedSchedule = Effect.fn("test.seedSchedule")(function* (userId: string) {
  const db = yield* PrismaService;

  yield* db.modelLimitSchedule.create({
    data: {
      userId,
      enabled: true,
      providers: [ModelProvider.OpenAICodex],
      timeZone: "Europe/Dublin",
    },
  });
});

const scheduleFor = (ctx: typeof BRUNO_CTX) =>
  runZQL(aiQueries.limitSchedule.fn({ args: {}, ctx }));

describe("ai.limitSchedule", () => {
  it.effect(
    "returns only the injected user's schedule",
    () =>
      Effect.gen(function* () {
        yield* seedSchedule(FABIA_USER_ID);

        expect(yield* scheduleFor(BRUNO_CTX)).toBeUndefined();
        expect((yield* scheduleFor(FABIA_CTX))?.userId).toBe(FABIA_USER_ID);

        yield* seedSchedule(BRUNO_USER_ID);

        const own = yield* scheduleFor(BRUNO_CTX);

        expect(own).toMatchObject({
          userId: BRUNO_USER_ID,
          enabled: true,
          resetMinute: 660,
          weekdays: [1, 2, 3, 4, 5],
          providers: [ModelProvider.OpenAICodex],
          timeZone: "Europe/Dublin",
          nextRunAt: null,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
