import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  ModelProvider,
  PrismaService,
} from "@reintersect/database";
import { Duration, Effect, Exit, Option } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator } from "#__test__/index";
import { memberClientMutators } from "#mutations/index";

const SEEDED_NEXT_RUN_AT = new Date("2026-01-05T06:00:00.000Z");

const SEEDED_UPDATED_AT = new Date("2026-01-01T00:00:00.000Z");

const SEEDED_TIME_ZONE = "Pacific/Auckland";

const NEW_TIME_ZONE = "America/Los_Angeles";

const RESET_MINUTE = 660;

const WEEKDAYS = [1, 2, 3, 4, 5];

const SESSION_WINDOW_MILLIS = Duration.toMillis(Duration.hours(5));

const MAX_LEAD_MILLIS = Duration.toMillis(Duration.days(8));

const NEW_ZONE_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: NEW_TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const newZoneWallClock = (instant: Date) => {
  const parts = NEW_ZONE_PARTS.formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value;

  return {
    weekday: WEEKDAY_NAMES.indexOf(part("weekday") ?? ""),
    minuteOfDay: Number(part("hour")) * 60 + Number(part("minute")),
  };
};

const seedSchedule = Effect.fn("test.seedSchedule")(function* (enabled: boolean) {
  const db = yield* PrismaService;

  return yield* db.modelLimitSchedule.create({
    data: {
      userId: BRUNO_USER_ID,
      enabled,
      resetMinute: RESET_MINUTE,
      weekdays: WEEKDAYS,
      providers: [ModelProvider.OpenAICodex],
      timeZone: SEEDED_TIME_ZONE,
      nextRunAt: enabled ? SEEDED_NEXT_RUN_AT : null,
      updatedAt: SEEDED_UPDATED_AT,
    },
  });
});

const findSchedule = Effect.flatMap(PrismaService, (db) =>
  db.modelLimitSchedule.findUnique({ where: { userId: BRUNO_USER_ID } }),
);

const memberTimeZone = Effect.flatMap(PrismaService, (db) =>
  db.member.findUnique({ where: { id: BRUNO_MEMBER_ID }, select: { timeZone: true } }),
);

const setTimeZone = (timeZone: string) =>
  runMutator(memberClientMutators.setTimeZone, { args: { timeZone }, ctx: BRUNO_CTX });

describe("[zero.client] member.setTimeZone limit schedule follow", () => {
  it.effect(
    "moves an enabled schedule to the new zone and recomputes its next send",
    Effect.fn(
      function* () {
        yield* seedSchedule(true);

        const changedAt = Date.now();

        yield* setTimeZone(NEW_TIME_ZONE);

        const schedule = yield* findSchedule.pipe(Effect.andThen(Option.fromNullable));
        const sendAt = Option.getOrThrow(Option.fromNullable(schedule.nextRunAt)).getTime();
        const resetAt = new Date(sendAt + SESSION_WINDOW_MILLIS);

        expect(yield* memberTimeZone).toEqual({ timeZone: NEW_TIME_ZONE });
        expect(schedule.timeZone).toBe(NEW_TIME_ZONE);
        expect(schedule.updatedAt).not.toEqual(SEEDED_UPDATED_AT);
        expect(newZoneWallClock(resetAt).minuteOfDay).toBe(RESET_MINUTE);
        expect(WEEKDAYS).toContain(newZoneWallClock(resetAt).weekday);
        expect(sendAt).toBeGreaterThanOrEqual(changedAt);
        expect(sendAt).toBeLessThanOrEqual(changedAt + MAX_LEAD_MILLIS);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a disabled schedule's next send empty",
    Effect.fn(
      function* () {
        yield* seedSchedule(false);
        yield* setTimeZone("Asia/Tokyo");

        expect(yield* findSchedule).toMatchObject({
          enabled: false,
          timeZone: "Asia/Tokyo",
          nextRunAt: null,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "only updates the member when there is no schedule",
    Effect.fn(
      function* () {
        const result = yield* setTimeZone("Asia/Tokyo").pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* memberTimeZone).toEqual({ timeZone: "Asia/Tokyo" });
        expect(yield* findSchedule).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "saves an unknown zone on the member and leaves the schedule untouched",
    Effect.fn(
      function* () {
        const seeded = yield* seedSchedule(true);
        const result = yield* setTimeZone("Mars/Olympus_Mons").pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(yield* memberTimeZone).toEqual({ timeZone: "Mars/Olympus_Mons" });
        expect(yield* findSchedule).toEqual(seeded);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
