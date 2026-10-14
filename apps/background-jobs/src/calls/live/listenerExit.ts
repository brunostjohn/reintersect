import type {
  ListenerExitReason,
  ListenerRedispatch,
  ListenerState,
  ListeningCall,
  OpenedListenSession,
  RoomSession,
  SegmentWriter,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { closeListenSession } from "@reintersect/effect/calls";
import {
  Cause,
  Clock,
  Deferred,
  Duration,
  Effect,
  Exit,
  FiberMap,
  HashSet,
  Option,
  Ref,
  SynchronizedRef,
} from "effect";
import { CallScheduling } from "#calls/scheduling";
import { drainSignaled } from "#lib/jobs/drainSignal";
import { captureListenerDropped, captureTranscriptLiveMinutes } from "./analytics";
import { bestEffort, publishListenerState } from "./fanout";
import { clearHeadline } from "./headlineStore";
import { clearLiveWindow, setListenerState } from "./window";

const TRACK_FLUSH_TIMEOUT = Duration.seconds(5);
const WRITER_FLUSH_TIMEOUT = Duration.seconds(10);
const EXIT_TAIL_BUDGET = Duration.seconds(30);
const REDISPATCH_DELAY = Duration.seconds(2);
const REDISPATCH_TIMEOUT = Duration.seconds(5);
const STEADY_RUN = Duration.seconds(30);

type DroppedReason = Exclude<ListenerExitReason, "call_ended" | "room_empty">;

const isDropped = (reason: ListenerExitReason): reason is DroppedReason =>
  reason !== "call_ended" && reason !== "room_empty";

const within =
  (budget: Duration.Duration) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(Effect.interruptible, Effect.timeout(budget));

const callIsLive = Effect.fn("calls.listener.callIsLive")(function* (callId: string) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUnique({ where: { id: callId }, select: { status: true } });

  return call?.status === "live";
});

const exitReason = Effect.fn("calls.listener.exitReason")(function* (
  exit: Exit.Exit<ListenerExitReason, unknown>,
) {
  const drained = yield* drainSignaled;

  return Exit.match(exit, {
    onSuccess: (reason): ListenerExitReason => reason,
    onFailure: (cause): ListenerExitReason =>
      Cause.isInterruptedOnly(cause) && drained ? "worker_shutdown" : "internal",
  });
});

export interface FinishListeningOptions {
  readonly call: ListeningCall;
  readonly session: RoomSession;
  readonly listen: OpenedListenSession;
  readonly writer: SegmentWriter;
  readonly state: SynchronizedRef.SynchronizedRef<ListenerState>;
  readonly stopping: Deferred.Deferred<void>;
  readonly tracks: FiberMap.FiberMap<string>;
  readonly exit: Exit.Exit<ListenerExitReason, unknown>;
  readonly redispatch: Ref.Ref<Option.Option<ListenerRedispatch>>;
}

export const finishListening = Effect.fn("calls.listener.finish")(function* ({
  call,
  session,
  listen,
  writer,
  state,
  stopping,
  tracks,
  exit,
  redispatch,
}: FinishListeningOptions) {
  yield* Deferred.succeed(stopping, undefined);
  yield* FiberMap.awaitEmpty(tracks).pipe(within(TRACK_FLUSH_TIMEOUT), Effect.ignore);
  yield* FiberMap.clear(tracks).pipe(within(TRACK_FLUSH_TIMEOUT), Effect.ignore);
  yield* writer.flush.pipe(within(WRITER_FLUSH_TIMEOUT), bestEffort("Live finals did not flush"));

  yield* Effect.gen(function* () {
    const nowMs = yield* Clock.currentTimeMillis;
    const final = yield* SynchronizedRef.get(state);

    const segmentCount = yield* writer.segmentCount;
    const live = yield* callIsLive(call.callId).pipe(Effect.orElseSucceed(() => true));
    const reason = live ? yield* exitReason(exit) : "call_ended";
    const listenedMs = nowMs - listen.startedAtMs;
    const pausedMs =
      final.pausedMs +
      Option.match(final.pausedSinceMs, { onNone: () => 0, onSome: (since) => nowMs - since });
    const restart =
      reason === "worker_shutdown" ||
      reason === "lease_lost" ||
      (reason === "room" && listenedMs >= Duration.toMillis(STEADY_RUN));

    yield* Effect.annotateCurrentSpan({ "call.id": call.callId, "call.listen_end_reason": reason });

    yield* Effect.when(
      Ref.set(
        redispatch,
        Option.some({ dispatchedAtMs: nowMs, delayMs: Duration.toMillis(REDISPATCH_DELAY) }),
      ),
      () => restart,
    );
    yield* closeListenSession({
      runId: listen.runId,
      endReason: reason,
      pausedMs,
      segmentCount,
      nowMs,
    }).pipe(bestEffort("Could not close the listen session"));
    yield* setListenerState({ callId: call.callId, state: "down" }).pipe(
      bestEffort("Could not store the listener state"),
    );
    yield* publishListenerState({ session, state: "down" }).pipe(
      bestEffort("Could not tell the room the listener left"),
    );

    yield* captureTranscriptLiveMinutes({
      call,
      listenedMs,
      tracks: HashSet.size(final.tracksSeen),
      segmentCount,
    });

    const failed = Exit.isFailure(exit) && !Cause.isInterruptedOnly(exit.cause);
    const dropped = Option.liftPredicate(reason, isDropped).pipe(Option.filter(() => !failed));

    yield* Option.match(dropped, {
      onNone: () => Effect.void,
      onSome: (droppedReason) => captureListenerDropped({ call, reason: droppedReason }),
    });
    yield* Effect.unless(
      clearHeadline(call.callId).pipe(bestEffort("Could not clear the live headline")),
      () => live && restart,
    );
    yield* Effect.unless(
      clearLiveWindow(call.callId).pipe(bestEffort("Could not clear the live window")),
      () => live,
    );
  }).pipe(
    within(EXIT_TAIL_BUDGET),
    Effect.catchTag("TimeoutException", () =>
      Effect.logWarning("The listener ran out of time to wrap up", { callId: call.callId }),
    ),
  );
});

export interface RedispatchListenerOptions {
  readonly callId: string;
  readonly redispatch: Ref.Ref<Option.Option<ListenerRedispatch>>;
}

export const redispatchListener = Effect.fn("calls.listener.redispatch")(function* ({
  callId,
  redispatch,
}: RedispatchListenerOptions) {
  const scheduling = yield* CallScheduling;

  const planned = yield* Ref.get(redispatch);

  yield* Option.match(planned, {
    onNone: () => Effect.void,
    onSome: ({ dispatchedAtMs, delayMs }) =>
      scheduling
        .scheduleListen({ callId, dispatchedAtMs, delayMs })
        .pipe(within(REDISPATCH_TIMEOUT), bestEffort("Could not re-dispatch the listener")),
  });
});

export const abandonListenSession = Effect.fn("calls.listener.abandonSession")(function* (
  runId: string,
) {
  const nowMs = yield* Clock.currentTimeMillis;

  yield* closeListenSession({
    runId,
    endReason: "internal" satisfies ListenerExitReason,
    pausedMs: 0,
    segmentCount: 0,
    nowMs,
  }).pipe(within(EXIT_TAIL_BUDGET), bestEffort("Could not close the listen session"));
});
