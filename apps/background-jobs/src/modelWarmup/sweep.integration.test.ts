import type { WarmAccountPayload } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_USER_ID, FABIA_USER_ID, ModelProvider, PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import {
  Array,
  Cause,
  Duration,
  Effect,
  Exit,
  Layer,
  Option,
  Order,
  Predicate,
  TestClock,
} from "effect";
import { beforeEach } from "vitest";
import { AddJobError } from "#exports/errors/index";
import { SweepModelLimitSchedules } from "#jobs/sweepModelLimitSchedules";
import { WarmupScheduling } from "./scheduling";

const DUBLIN = "Europe/Dublin";

const WORKDAYS = [1, 2, 3, 4, 5];

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const MONDAY = "2026-10-05";

const MONDAY_SEND = Date.parse("2026-10-05T05:00:00.000Z");

const TUESDAY_SEND = Date.parse("2026-10-06T05:00:00.000Z");

const ONE_MINUTE = Duration.toMillis(Duration.minutes(1));

interface SchedulingFake {
  calls: Array<WarmAccountPayload>;
  failingUserIds: ReadonlyArray<string>;
  settingsChange: Option.Option<Date>;
}

interface ScheduleSeed {
  readonly userId: string;
  readonly enabled: boolean;
  readonly resetMinute: number;
  readonly weekdays: Array<number>;
  readonly providers: Array<ModelProvider>;
  readonly nextRunAt: Date | null;
}

interface AccountSeed {
  readonly id: string;
  readonly provider?: ModelProvider;
  readonly warmupDayLocal?: string | null;
}

const fake: SchedulingFake = { calls: [], failingUserIds: [], settingsChange: Option.none() };

const SchedulingTestLayer = Layer.effect(
  WarmupScheduling,
  Effect.map(PrismaService, (db) => ({
    scheduleWarmAccount: (payload: WarmAccountPayload) =>
      Effect.gen(function* () {
        if (Array.contains(fake.failingUserIds, payload.userId)) {
          return yield* new AddJobError({
            jobId: "warm-model-account",
            originalError: Option.none(),
          });
        }

        fake.calls.push(payload);

        yield* Option.match(fake.settingsChange, {
          onNone: () => Effect.void,
          onSome: (nextRunAt) =>
            db.modelLimitSchedule
              .update({ where: { userId: payload.userId }, data: { nextRunAt } })
              .pipe(Effect.orDie, Effect.asVoid),
        });
      }),
  })),
);

const TEST_LAYER = SchedulingTestLayer.pipe(Layer.provideMerge(createAllDbsLayer({ seed: true })));

const byAuthId = Order.mapInput(Order.string, ({ authId }: WarmAccountPayload) => authId);

const seedSchedule = (overrides: Partial<ScheduleSeed> = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.modelLimitSchedule.create({
      data: {
        userId: AUSTIN_USER_ID,
        enabled: true,
        resetMinute: 660,
        weekdays: WORKDAYS,
        providers: [ModelProvider.AnthropicClaudeCode],
        timeZone: DUBLIN,
        nextRunAt: new Date(MONDAY_SEND),
        ...overrides,
      },
    }),
  );

const seedAccount = ({
  id,
  provider = ModelProvider.AnthropicClaudeCode,
  warmupDayLocal = null,
}: AccountSeed) =>
  Effect.flatMap(PrismaService, (db) =>
    db.thirdPartyModelAuth.create({
      data: {
        id,
        userId: AUSTIN_USER_ID,
        provider,
        providerAccountId: `${id}@reintersect.dev`,
        warmupDayLocal,
      },
    }),
  );

const sweepAt = (now: number, forceDue = false) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(now);
    yield* SweepModelLimitSchedules.run({ forceDue }, Option.none());
  });

const nextRunAtOf = (userId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.modelLimitSchedule.findUniqueOrThrow({ where: { userId }, select: { nextRunAt: true } }),
  ).pipe(Effect.map(({ nextRunAt }) => nextRunAt));

const accountOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.thirdPartyModelAuth.findUniqueOrThrow({
      where: { id },
      select: { warmupDayLocal: true, warmupOutcome: true, warmupAt: true, warmupResetsAt: true },
    }),
  );

const capturedOutcomes = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filterMap(events, ({ event, properties }) =>
    event === "model_window_warmup_finished" ? Option.some(properties?.outcome) : Option.none(),
  );
});

const scheduledCalls = () => Array.sort(fake.calls, byAuthId);

describe("sweepLimitSchedules", () => {
  beforeEach(() => {
    fake.calls = [];
    fake.failingUserIds = [];
    fake.settingsChange = Option.none();
  });

  it.effect(
    "enqueues each selected account of a due schedule, then advances to the next occurrence",
    () =>
      Effect.gen(function* () {
        yield* seedSchedule({
          providers: [ModelProvider.AnthropicClaudeCode, ModelProvider.OpenAICodex],
        });
        yield* seedAccount({ id: "austin-claude" });
        yield* seedAccount({ id: "austin-codex", provider: ModelProvider.OpenAICodex });

        yield* sweepAt(MONDAY_SEND + 10 * ONE_MINUTE);

        expect(scheduledCalls()).toStrictEqual([
          {
            authId: "austin-claude",
            userId: AUSTIN_USER_ID,
            dayLocal: MONDAY,
            plannedAt: MONDAY_SEND,
          },
          {
            authId: "austin-codex",
            userId: AUSTIN_USER_ID,
            dayLocal: MONDAY,
            plannedAt: MONDAY_SEND,
          },
        ]);
        expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(new Date(TUESDAY_SEND));
      }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("records one Missed past the grace period and advances once after an outage", () =>
    Effect.gen(function* () {
      const now = Date.parse("2026-10-07T07:00:00.000Z");

      yield* seedSchedule();
      yield* seedAccount({ id: "austin-claude" });

      yield* sweepAt(now);
      yield* sweepAt(now);

      expect(fake.calls).toStrictEqual([]);
      expect(yield* accountOf("austin-claude")).toEqual({
        warmupDayLocal: MONDAY,
        warmupOutcome: "Missed",
        warmupAt: new Date(MONDAY_SEND),
        warmupResetsAt: null,
      });
      expect(yield* capturedOutcomes).toStrictEqual(["missed"]);
      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(
        new Date("2026-10-08T05:00:00.000Z"),
      );
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("leaves a schedule that is not due yet untouched", () =>
    Effect.gen(function* () {
      yield* seedSchedule();
      yield* seedAccount({ id: "austin-claude" });

      yield* sweepAt(MONDAY_SEND - ONE_MINUTE);

      expect(fake.calls).toStrictEqual([]);
      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(new Date(MONDAY_SEND));
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("ignores a disabled schedule, even on a forced run", () =>
    Effect.gen(function* () {
      yield* seedSchedule({ enabled: false });
      yield* seedAccount({ id: "austin-claude" });

      yield* sweepAt(MONDAY_SEND + ONE_MINUTE);
      yield* sweepAt(MONDAY_SEND + ONE_MINUTE, true);

      expect(fake.calls).toStrictEqual([]);
      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(new Date(MONDAY_SEND));
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect(
    "skips accounts already warmed that day, of an unselected provider, or of another member",
    () =>
      Effect.gen(function* () {
        yield* seedSchedule();
        yield* seedAccount({ id: "austin-claude-fresh" });
        yield* seedAccount({ id: "austin-claude-friday", warmupDayLocal: "2026-10-02" });
        yield* seedAccount({ id: "austin-claude-done", warmupDayLocal: MONDAY });
        yield* seedAccount({ id: "austin-codex", provider: ModelProvider.OpenAICodex });

        yield* sweepAt(MONDAY_SEND);

        expect(Array.map(scheduledCalls(), ({ authId }) => authId)).toStrictEqual([
          "austin-claude-fresh",
          "austin-claude-friday",
        ]);
      }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("lets a settings change made during the sweep win over the advance", () =>
    Effect.gen(function* () {
      const changed = new Date("2026-10-05T06:00:00.000Z");

      fake.settingsChange = Option.some(changed);

      yield* seedSchedule();
      yield* seedAccount({ id: "austin-claude" });

      yield* sweepAt(MONDAY_SEND);

      expect(fake.calls).toHaveLength(1);
      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(changed);
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("enqueues once when two ticks land on the same instant", () =>
    Effect.gen(function* () {
      yield* seedSchedule();
      yield* seedAccount({ id: "austin-claude" });

      yield* sweepAt(MONDAY_SEND);
      yield* sweepAt(MONDAY_SEND);

      expect(fake.calls).toStrictEqual([
        {
          authId: "austin-claude",
          userId: AUSTIN_USER_ID,
          dayLocal: MONDAY,
          plannedAt: MONDAY_SEND,
        },
      ]);
      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(new Date(TUESDAY_SEND));
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("forces a run from now for the day five hours ahead without advancing", () =>
    Effect.gen(function* () {
      const now = Date.parse("2026-10-05T20:00:00.000Z");

      yield* seedSchedule({ nextRunAt: new Date(TUESDAY_SEND) });
      yield* seedAccount({ id: "austin-claude" });

      yield* sweepAt(now, true);

      expect(fake.calls).toStrictEqual([
        { authId: "austin-claude", userId: AUSTIN_USER_ID, dayLocal: "2026-10-06", plannedAt: now },
      ]);
      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(new Date(TUESDAY_SEND));
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("keeps sweeping other schedules when one fails, then fails the run", () =>
    Effect.gen(function* () {
      fake.failingUserIds = [FABIA_USER_ID];

      yield* seedSchedule({ userId: FABIA_USER_ID });
      yield* seedSchedule();
      yield* seedAccount({ id: "austin-claude" });

      const exit = yield* Effect.exit(sweepAt(MONDAY_SEND));

      expect(
        Exit.isFailure(exit) &&
          Option.exists(Cause.failureOption(exit.cause), Predicate.isTagged("AddJobError")),
      ).toBe(true);
      expect(Array.map(fake.calls, ({ authId }) => authId)).toStrictEqual(["austin-claude"]);
      expect(yield* nextRunAtOf(FABIA_USER_ID)).toStrictEqual(new Date(MONDAY_SEND));
      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(new Date(TUESDAY_SEND));
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("records one outcome per account across Dublin's fall-back night", () =>
    Effect.gen(function* () {
      const firstSend = Date.parse("2026-10-24T19:30:00.000Z");
      const repeatedSend = Date.parse("2026-10-24T20:30:00.000Z");

      yield* seedSchedule({
        resetMinute: 90,
        weekdays: EVERY_DAY,
        nextRunAt: new Date(firstSend),
      });
      yield* seedAccount({ id: "austin-claude" });

      yield* sweepAt(firstSend + 35 * ONE_MINUTE);

      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(new Date(repeatedSend));

      yield* sweepAt(repeatedSend + ONE_MINUTE / 2);

      expect(fake.calls).toStrictEqual([]);
      expect(yield* accountOf("austin-claude")).toMatchObject({
        warmupDayLocal: "2026-10-25",
        warmupOutcome: "Missed",
      });
      expect(yield* capturedOutcomes).toStrictEqual(["missed"]);
      expect(yield* nextRunAtOf(AUSTIN_USER_ID)).toStrictEqual(
        new Date("2026-10-25T20:30:00.000Z"),
      );
    }).pipe(Effect.provide(TEST_LAYER)),
  );
});
