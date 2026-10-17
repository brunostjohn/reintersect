import type { CallStatus } from "@reintersect/database/generatedClient";
import type {
  ListenerCall,
  ListenerExitReason,
  ListenerRedispatch,
  ListeningCall,
  RoomSession,
  SegmentWriter,
} from "#calls/live/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { callLiveHeadlineKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { ALL_HANDS_TEAM_ID, BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  FiberMap,
  Layer,
  Option,
  Ref,
  Stream,
  SynchronizedRef,
  TestClock,
} from "effect";
import { CallTestLayer, seedCall, seedListenSession } from "#calls/callTestFixtures";
import { storeHeadline } from "#calls/live/headlineStore";
import { finishListening } from "#calls/live/listenerExit";
import { INITIAL_STATE } from "#calls/live/listenerState";

const NOW_MS = Date.parse("2026-09-25T10:00:00.000Z");

const TestLayer = AnalyticsTestLayer.pipe(Layer.provideMerge(CallTestLayer));

const circleCallFor = (callId: string): ListenerCall => ({
  callId,
  roomName: `call_${callId}`,
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
  postId: `${callId}-post`,
  teamSlug: "all-hands",
  createdByMemberId: BRUNO_MEMBER_ID,
  createdByUserId: `${callId}-user`,
});

const listenerCall = (callId: string): ListeningCall => ({
  ...circleCallFor(callId),
  circle: Option.some(circleCallFor(callId)),
});

const idleWriter: SegmentWriter = {
  offer: () => Effect.void,
  flush: Effect.void,
  segmentCount: Effect.succeed(0),
};

const quietSession: RoomSession = {
  events: Stream.empty,
  publish: () => Effect.void,
  remoteIdentities: Effect.succeed([]),
};

interface StartFinishingOptions {
  readonly callId: string;
  readonly status?: CallStatus;
  readonly exit: Exit.Exit<ListenerExitReason, unknown>;
  readonly listenedMs: number;
  readonly writer?: SegmentWriter;
  readonly session?: RoomSession;
  readonly headline?: string;
}

const startFinishing = Effect.fn("test.startFinishing")(function* ({
  callId,
  status = "live",
  exit,
  listenedMs,
  writer = idleWriter,
  session = quietSession,
  headline,
}: StartFinishingOptions) {
  const runId = `${callId}-run`;
  const startedAtMs = NOW_MS - listenedMs;

  yield* TestClock.setTime(NOW_MS);
  yield* seedCall({ callId, status });
  yield* Effect.when(
    storeHeadline({ callId, headline: { text: headline ?? "", atMs: listenedMs } }),
    () => headline !== undefined,
  );

  const opened = yield* seedListenSession({ callId, runId, startedAt: new Date(startedAtMs) });
  const redispatch = yield* Ref.make(Option.none<ListenerRedispatch>());
  const state = yield* SynchronizedRef.make(INITIAL_STATE);
  const stopping = yield* Deferred.make<void>();
  const tracks = yield* FiberMap.make<string>();

  const fiber = yield* finishListening({
    call: listenerCall(callId),
    session,
    listen: {
      runId,
      sessionId: opened.id,
      transcriptVersion: 1,
      timelineOriginMs: startedAtMs,
      nextSeq: 0,
      startedAtMs,
    },
    writer,
    state,
    stopping,
    tracks,
    exit,
    redispatch,
  }).pipe(Effect.uninterruptible, Effect.fork);

  return { fiber, redispatch };
});

const endReasonOf = (callId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.callListenSession.findFirstOrThrow({
      where: { callId },
      select: { endedAt: true, endReason: true },
    }),
  );

const droppedReasons = (callId: string) =>
  PosthogTest.pipe(
    Effect.flatMap((posthog) => posthog.getCapturedEvents),
    Effect.map((events) =>
      events
        .filter(
          ({ event, properties }) =>
            event === "call_listener_dropped" && properties?.call_id === callId,
        )
        .map(({ properties }) => properties?.reason),
    ),
  );

const headlineOf = Effect.fn("test.headlineOf")(function* (callId: string) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: { liveHeadline: true, liveHeadlineAt: true },
  });

  return { ...call, stored: yield* redis.get(callLiveHeadlineKey(callId)) };
});

const settle = Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });

const REDISPATCH = Option.some({ dispatchedAtMs: NOW_MS, delayMs: 2000 });

interface ExitCase {
  readonly name: string;
  readonly status: CallStatus;
  readonly reason: ListenerExitReason;
  readonly listenedMs: number;
  readonly endReason: ListenerExitReason;
  readonly redispatch: Option.Option<ListenerRedispatch>;
  readonly dropped: ReadonlyArray<string>;
}

const EXIT_CASES: ReadonlyArray<ExitCase> = [
  {
    name: "re-dispatches after a worker drain",
    status: "live",
    reason: "worker_shutdown",
    listenedMs: 5000,
    endReason: "worker_shutdown",
    redispatch: REDISPATCH,
    dropped: ["worker_shutdown"],
  },
  {
    name: "re-dispatches after a lost lease",
    status: "live",
    reason: "lease_lost",
    listenedMs: 5000,
    endReason: "lease_lost",
    redispatch: REDISPATCH,
    dropped: ["lease_lost"],
  },
  {
    name: "re-dispatches after a room drop once it had listened for 30 seconds",
    status: "live",
    reason: "room",
    listenedMs: 31_000,
    endReason: "room",
    redispatch: REDISPATCH,
    dropped: ["room"],
  },
  {
    name: "stays down after a room drop within 30 seconds",
    status: "live",
    reason: "room",
    listenedMs: 10_000,
    endReason: "room",
    redispatch: Option.none(),
    dropped: ["room"],
  },
  {
    name: "leaves an empty room without reporting a drop or coming back",
    status: "live",
    reason: "room_empty",
    listenedMs: 60_000,
    endReason: "room_empty",
    redispatch: Option.none(),
    dropped: [],
  },
  {
    name: "closes as call_ended once the call is over",
    status: "ended",
    reason: "room",
    listenedMs: 60_000,
    endReason: "call_ended",
    redispatch: Option.none(),
    dropped: [],
  },
];

describe("finishListening", () => {
  for (const exitCase of EXIT_CASES) {
    it.effect(
      exitCase.name,
      () =>
        Effect.gen(function* () {
          const callId = `exit-${exitCase.endReason}-${exitCase.listenedMs}`;

          const { fiber, redispatch } = yield* startFinishing({
            callId,
            status: exitCase.status,
            exit: Exit.succeed(exitCase.reason),
            listenedMs: exitCase.listenedMs,
          });

          yield* Fiber.join(fiber);

          expect(yield* endReasonOf(callId)).toEqual({
            endedAt: expect.any(Date),
            endReason: exitCase.endReason,
          });
          expect(yield* Ref.get(redispatch)).toStrictEqual(exitCase.redispatch);
          expect(yield* droppedReasons(callId)).toEqual(exitCase.dropped);
        }).pipe(Effect.scoped, Effect.provide(TestLayer)),
      { timeout: 60_000 },
    );
  }

  it.effect(
    "gives up on a writer flush that never finishes even inside an exit finalizer",
    () =>
      Effect.gen(function* () {
        const { fiber } = yield* startFinishing({
          callId: "exit-stuck-writer",
          exit: Exit.succeed("room"),
          listenedMs: 60_000,
          writer: { ...idleWriter, flush: Effect.never },
        });

        yield* settle;
        yield* TestClock.adjust(Duration.seconds(10));
        yield* Fiber.join(fiber);

        expect(yield* endReasonOf("exit-stuck-writer")).toEqual({
          endedAt: expect.any(Date),
          endReason: "room",
        });
      }).pipe(Effect.scoped, Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "gives up on the wrap-up after its budget when the room never takes the last publish",
    () =>
      Effect.gen(function* () {
        const publishing = yield* Deferred.make<void>();

        const { fiber } = yield* startFinishing({
          callId: "exit-stuck-room",
          exit: Exit.succeed("room"),
          listenedMs: 60_000,
          session: {
            ...quietSession,
            publish: () =>
              Deferred.succeed(publishing, undefined).pipe(Effect.zipRight(Effect.never)),
          },
        });

        yield* Deferred.await(publishing);
        yield* settle;
        yield* TestClock.adjust(Duration.seconds(30));
        yield* Fiber.join(fiber);

        expect(yield* endReasonOf("exit-stuck-room")).toEqual({
          endedAt: expect.any(Date),
          endReason: "room",
        });
      }).pipe(Effect.scoped, Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the headline through a restart and clears it once the listener leaves for good",
    () =>
      Effect.gen(function* () {
        const restarting = yield* startFinishing({
          callId: "exit-headline-restart",
          exit: Exit.succeed("worker_shutdown"),
          listenedMs: 5000,
          headline: "on the pricing page now",
        });

        yield* Fiber.join(restarting.fiber);

        const leaving = yield* startFinishing({
          callId: "exit-headline-empty",
          exit: Exit.succeed("room_empty"),
          listenedMs: 60_000,
          headline: "on the pricing page now",
        });

        yield* Fiber.join(leaving.fiber);

        expect(yield* headlineOf("exit-headline-restart")).toEqual({
          liveHeadline: "on the pricing page now",
          liveHeadlineAt: new Date(NOW_MS),
          stored: JSON.stringify({ text: "on the pricing page now", atMs: 5000 }),
        });
        expect(yield* headlineOf("exit-headline-empty")).toEqual({
          liveHeadline: null,
          liveHeadlineAt: null,
          stored: null,
        });
      }).pipe(Effect.scoped, Effect.provide(TestLayer)),
    { timeout: 60_000 },
  );
});
