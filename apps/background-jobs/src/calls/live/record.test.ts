import type { OffRecordWatch } from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Deferred, Effect, Fiber, Option, Ref, Stream, SubscriptionRef } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { transcribeOnRecord, watchOffRecord } from "#calls/live/record";

const settle = Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });

const fakeWatch = (offRecord: SubscriptionRef.SubscriptionRef<boolean>): OffRecordWatch => {
  const reached = (wanted: boolean) =>
    offRecord.changes.pipe(
      Stream.filter((current) => current === wanted),
      Stream.take(1),
      Stream.runDrain,
    );

  return {
    current: Effect.map(SubscriptionRef.get(offRecord), (off) =>
      off ? Option.some({ since: 0, byName: null }) : Option.none(),
    ),
    offRecord: SubscriptionRef.get(offRecord),
    onRecord: reached(false),
    wentOffRecord: reached(true),
    recheck: Effect.void,
  };
};

const harness = Effect.gen(function* () {
  const offRecord = yield* SubscriptionRef.make(false);
  const stopping = yield* Deferred.make<void>();
  const runs = yield* Ref.make(0);

  const loop = (transcribe: (stop: Effect.Effect<void>) => Effect.Effect<void>) =>
    transcribeOnRecord({
      record: fakeWatch(offRecord),
      stops: [stopping],
      transcribe: (stop) =>
        Ref.update(runs, (count) => count + 1).pipe(Effect.zipRight(transcribe(stop))),
    });

  return { offRecord, stopping, runs, loop };
});

describe("transcribeOnRecord", () => {
  it.effect("stops sending audio off the record and starts again when the call is back on", () =>
    Effect.gen(function* () {
      const { offRecord, stopping, runs, loop } = yield* harness;

      const fiber = yield* Effect.fork(loop((stop) => stop));

      yield* settle;
      const first = yield* Ref.get(runs);

      yield* SubscriptionRef.set(offRecord, true);
      yield* settle;
      const whileOff = yield* Ref.get(runs);
      const pausedFiber = yield* Fiber.poll(fiber);

      yield* SubscriptionRef.set(offRecord, false);
      yield* settle;
      const resumed = yield* Ref.get(runs);

      yield* Deferred.succeed(stopping, undefined);
      yield* Fiber.join(fiber);

      expect([first, whileOff, resumed]).toStrictEqual([1, 1, 2]);
      expect(Option.isNone(pausedFiber)).toBe(true);
    }),
  );

  it.effect("never starts while the call is off the record and ends when the listener stops", () =>
    Effect.gen(function* () {
      const { offRecord, stopping, runs, loop } = yield* harness;

      yield* SubscriptionRef.set(offRecord, true);

      const fiber = yield* Effect.fork(loop((stop) => stop));

      yield* settle;
      yield* Deferred.succeed(stopping, undefined);
      yield* Fiber.join(fiber);

      expect(yield* Ref.get(runs)).toBe(0);
    }),
  );

  it.effect("finishes when the track's audio ends on the record", () =>
    Effect.gen(function* () {
      const { runs, loop } = yield* harness;

      yield* loop(() => Effect.void);

      expect(yield* Ref.get(runs)).toBe(1);
    }),
  );
});

describe("watchOffRecord", () => {
  it.scoped(
    "reads when the call went off the record and who took it off",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const since = new Date("2026-09-22T10:04:00.000Z");

        yield* seedCall({ callId: "record-watch", status: "live" });
        yield* db.call.update({ where: { id: "record-watch" }, data: { offRecordSince: since } });
        yield* db.callOffRecordPeriod.create({
          data: { callId: "record-watch", startedAt: since, startedById: BRUNO_MEMBER_ID },
        });

        const bruno = yield* db.member.findUniqueOrThrow({
          where: { id: BRUNO_MEMBER_ID },
          select: { user: true },
        });
        const watch = yield* watchOffRecord("record-watch");
        const off = yield* watch.current;

        yield* db.call.update({ where: { id: "record-watch" }, data: { offRecordSince: null } });
        yield* watch.recheck;

        expect(off).toStrictEqual(
          Option.some({ since: since.getTime(), byName: userDisplayName(bruno.user) }),
        );
        expect(yield* watch.offRecord).toBe(false);
        yield* watch.onRecord;
      }).pipe(Effect.provide(CallTestLayer)),
    { timeout: 60_000 },
  );
});
