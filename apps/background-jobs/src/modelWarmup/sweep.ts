import type { ModelProvider } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { memberLocalDay, nextWarmup, SESSION_WINDOW } from "@reintersect/effect/utils";
import { Array, Cause, Clock, Duration, Effect, Exit, Number, Option, pipe } from "effect";
import { isPastGrace } from "./grace";
import { recordWarmupOutcome } from "./record";
import { WarmupScheduling } from "./scheduling";

const SWEEP_BATCH_SIZE = 500;

const SWEEP_CONCURRENCY = 4;

const SESSION_WINDOW_MILLIS = Duration.toMillis(SESSION_WINDOW);

interface SweepScheduleOptions {
  readonly userId: string;
  readonly resetMinute: number;
  readonly weekdays: ReadonlyArray<number>;
  readonly providers: ReadonlyArray<ModelProvider>;
  readonly timeZone: string;
  readonly nextRunAt: Date | null;
  readonly now: number;
  readonly forceDue: boolean;
}

const sweepSchedule = Effect.fn("modelWarmup.sweepSchedule")(function* ({
  userId,
  resetMinute,
  weekdays,
  providers,
  timeZone,
  nextRunAt,
  now,
  forceDue,
}: SweepScheduleOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* WarmupScheduling;

  const plannedAt = pipe(
    Option.fromNullable(nextRunAt),
    Option.filter(() => !forceDue),
    Option.map((at) => at.getTime()),
    Option.getOrElse(() => now),
  );
  const dayLocal = memberLocalDay({ now: new Date(plannedAt + SESSION_WINDOW_MILLIS), timeZone });
  const late = isPastGrace({ plannedAt, now });
  const accounts = yield* db.thirdPartyModelAuth.findMany({
    where: {
      userId,
      provider: { in: [...providers] },
      OR: [{ warmupDayLocal: null }, { warmupDayLocal: { lt: dayLocal } }],
    },
    select: { id: true, provider: true },
  });

  yield* Effect.annotateCurrentSpan({
    "model_warmup.accounts": accounts.length,
    "model_warmup.late": late,
  });

  const tally = yield* Effect.if(late, {
    onTrue: () =>
      Effect.forEach(accounts, (account) =>
        recordWarmupOutcome({
          account: { ...account, userId },
          dayLocal,
          plannedAt,
          outcome: "Missed",
          at: now,
          resetsAt: Option.none(),
        }),
      ).pipe(
        Effect.map((recorded) => ({ enqueued: 0, missed: Array.filter(recorded, Boolean).length })),
      ),
    onFalse: () =>
      Effect.forEach(
        accounts,
        (account) =>
          scheduling.scheduleWarmAccount({ authId: account.id, userId, dayLocal, plannedAt }),
        { discard: true },
      ).pipe(Effect.as({ enqueued: accounts.length, missed: 0 })),
  });

  yield* db.modelLimitSchedule
    .updateMany({
      where: { userId, nextRunAt },
      data: {
        nextRunAt: pipe(
          nextWarmup({
            resetMinute,
            weekdays,
            timeZone,
            after: new Date(Math.max(now, plannedAt)),
          }),
          Option.map(({ sendAt }) => sendAt),
          Option.getOrNull,
        ),
      },
    })
    .pipe(Effect.unless(() => forceDue));

  return tally;
});

interface SweepLimitSchedulesOptions {
  readonly forceDue: boolean;
}

export const sweepLimitSchedules = Effect.fn("modelWarmup.sweepLimitSchedules")(function* ({
  forceDue,
}: SweepLimitSchedulesOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const schedules = yield* db.modelLimitSchedule.findMany({
    where: forceDue ? { enabled: true } : { enabled: true, nextRunAt: { lte: new Date(now) } },
    orderBy: { nextRunAt: "asc" },
    take: SWEEP_BATCH_SIZE,
    select: {
      userId: true,
      resetMinute: true,
      weekdays: true,
      providers: true,
      timeZone: true,
      nextRunAt: true,
    },
  });
  const exits = yield* Effect.forEach(
    schedules,
    (schedule) =>
      Effect.exit(
        sweepSchedule({ ...schedule, now, forceDue }).pipe(
          Effect.tapErrorCause((cause) =>
            Effect.logWarning("Failed to sweep a model limit schedule", {
              userId: schedule.userId,
              cause,
            }),
          ),
        ),
      ),
    { concurrency: SWEEP_CONCURRENCY },
  );
  const tallies = exits.filter(Exit.isSuccess).map(({ value }) => value);
  const causes = exits.filter(Exit.isFailure).map(({ cause }) => cause);

  yield* Effect.annotateCurrentSpan({
    "model_warmup.due": schedules.length,
    "model_warmup.enqueued": Number.sumAll(tallies.map(({ enqueued }) => enqueued)),
    "model_warmup.missed": Number.sumAll(tallies.map(({ missed }) => missed)),
    "model_warmup.failed": causes.length,
  });

  if (causes.length === 0) return;

  return yield* Effect.failCause(causes.reduce(Cause.parallel));
});
