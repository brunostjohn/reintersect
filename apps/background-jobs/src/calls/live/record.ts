import type { OffRecordState, OffRecordWatch } from "./types";
import { PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Deferred, Duration, Effect, Option, Stream, SubscriptionRef } from "effect";

export const RECORD_RECHECK_INTERVAL = Duration.seconds(5);

export const watchOffRecord = Effect.fn("calls.live.watchOffRecord")(function* (callId: string) {
  const db = yield* PrismaService;

  const current = yield* SubscriptionRef.make(Option.none<OffRecordState>());
  const reads = yield* Effect.makeSemaphore(1);

  const startedByName = (memberId: string) =>
    db.member
      .findUnique({
        where: { id: memberId },
        select: { user: { select: { name: true, firstName: true, lastName: true } } },
      })
      .pipe(Effect.map((member) => (member === null ? null : userDisplayName(member.user))));

  const read = Effect.gen(function* () {
    const row = yield* db.call.findUnique({
      where: { id: callId },
      select: {
        offRecordSince: true,
        offRecordPeriods: {
          where: { endedAt: null },
          orderBy: { startedAt: "desc" },
          take: 1,
          select: { startedById: true },
        },
      },
    });
    const since = Option.fromNullable(row?.offRecordSince);

    if (Option.isNone(since)) return Option.none<OffRecordState>();

    const byName = yield* Option.match(Array.head(row?.offRecordPeriods ?? []), {
      onNone: () => Effect.succeed(null),
      onSome: ({ startedById }) => startedByName(startedById),
    });

    return Option.some<OffRecordState>({ since: since.value.getTime(), byName });
  });
  const recheck = read.pipe(
    Effect.flatMap((state) => SubscriptionRef.set(current, state)),
    reads.withPermits(1),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not check whether the call is off the record", cause),
    ),
  );
  const reached = (offRecord: boolean) =>
    current.changes.pipe(
      Stream.filter((state) => Option.isSome(state) === offRecord),
      Stream.take(1),
      Stream.runDrain,
    );

  yield* recheck;
  yield* recheck.pipe(Effect.delay(RECORD_RECHECK_INTERVAL), Effect.forever, Effect.forkScoped);

  return {
    current: SubscriptionRef.get(current),
    offRecord: Effect.map(SubscriptionRef.get(current), Option.isSome),
    onRecord: reached(false),
    wentOffRecord: reached(true),
    recheck,
  } satisfies OffRecordWatch;
});

export interface TranscribeOnRecordOptions<E, R> {
  readonly record: OffRecordWatch;
  readonly stops: ReadonlyArray<Deferred.Deferred<void>>;
  readonly transcribe: (stop: Effect.Effect<void>) => Effect.Effect<void, E, R>;
}

export const transcribeOnRecord = Effect.fn("calls.live.transcribeOnRecord")(function* <E, R>({
  record,
  stops,
  transcribe,
}: TranscribeOnRecordOptions<E, R>) {
  const stopped = Effect.raceAll(Array.map(stops, Deferred.await));
  const isStopped = Effect.exists(stops, Deferred.isDone);

  const pass = Effect.gen(function* () {
    const resumed = yield* Effect.raceFirst(
      record.onRecord.pipe(Effect.as(true)),
      stopped.pipe(Effect.as(false)),
    );

    if (!resumed || (yield* isStopped)) return false;

    const paused = yield* Deferred.make<void>();

    yield* transcribe(
      Effect.raceFirst(
        stopped,
        record.wentOffRecord.pipe(
          Effect.zipRight(Deferred.succeed(paused, undefined)),
          Effect.asVoid,
        ),
      ),
    );

    return (yield* Deferred.isDone(paused)) && !(yield* isStopped);
  });

  yield* pass.pipe(Effect.repeat({ while: (again) => again }));
});
