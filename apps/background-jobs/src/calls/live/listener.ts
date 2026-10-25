import type { CallListenerState } from "@reintersect/effect/schema/callLive";
import type {
  AwayTracker,
  CircleMember,
  ListenerExitReason,
  ListenerRedispatch,
  ListenerState,
  ListeningCall,
  OffRecordWatch,
  OpenedListenSession,
  RoomSession,
  RoomSessionEvent,
  SegmentWriter,
} from "./types";
import type { MeetingVoices } from "./voiceTypes";
import { createId } from "@paralleldrive/cuid2";
import { evictStaleListener, mintListenerJoin, openListenSession } from "@reintersect/effect/calls";
import {
  Array,
  Clock,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  FiberMap,
  HashMap,
  Match,
  Option,
  Ref,
  Stream,
  SynchronizedRef,
} from "effect";
import { drainRequested } from "#lib/jobs/drainSignal";
import { captureListenerDropped, captureListenerStarted } from "./analytics";
import { makeAwayTracker } from "./away";
import { loadCircleMembers } from "./circleMembers";
import { bestEffort, publishListenerState, welcomeParticipant } from "./fanout";
import { callsLiveEnabled } from "./flag";
import { isGreetedKind, makeGuestGreeter } from "./hookEchoes";
import { holdLease } from "./lease";
import { abandonListenSession, finishListening, redispatchListener } from "./listenerExit";
import { loadListenerCall } from "./listenerLoad";
import {
  INITIAL_STATE,
  withoutTrack,
  withPauseAccounting,
  withTrackSocket,
  withTrackStarted,
} from "./listenerState";
import { type LiveTrackContext, runLiveTrack } from "./liveTrack";
import { makeMeetingVoices } from "./meetingVoices";
import { runLiveMinutes } from "./minute";
import { watchOffRecord } from "./record";
import { watchRoomPresence } from "./roomPresence";
import { CallRoomSessions } from "./roomSession";
import { makeSegmentWriter } from "./segments";
import { setListenerState } from "./window";

const TRACK_UNSUBSCRIBE_GRACE = Duration.seconds(5);

interface ListenOptions {
  readonly call: ListeningCall;
  readonly session: RoomSession;
  readonly listen: OpenedListenSession;
  readonly writer: SegmentWriter;
  readonly state: SynchronizedRef.SynchronizedRef<ListenerState>;
  readonly stopping: Deferred.Deferred<void>;
  readonly tracks: FiberMap.FiberMap<string>;
  readonly circleMembers: ReadonlyArray<CircleMember>;
  readonly away: AwayTracker;
  readonly record: OffRecordWatch;
  readonly voices: MeetingVoices;
}

const listenForEvents = Effect.fn("calls.listener.events")(function* ({
  call,
  session,
  listen,
  writer,
  state,
  stopping,
  tracks,
  circleMembers,
  away,
  record,
  voices,
}: ListenOptions) {
  const unsubscribed = yield* Ref.make(HashMap.empty<string, Deferred.Deferred<void>>());
  const presence = yield* watchRoomPresence(session);
  const guests = yield* Effect.transposeMapOption(call.circle, (circleCall) =>
    makeGuestGreeter({ call: circleCall, session }),
  );

  const greet = (identity: string) =>
    Option.match(guests, {
      onNone: () => Effect.void,
      onSome: (greeter) => greeter.greet(identity).pipe(Effect.unlessEffect(record.offRecord)),
    });

  const announce = (published: CallListenerState) =>
    voices.modes.snapshot.pipe(
      Effect.flatMap((tracked) =>
        setListenerState({
          callId: call.callId,
          state: published,
          voices: tracked,
          evalCapture: voices.evalCapture,
        }).pipe(
          Effect.zipRight(
            publishListenerState({
              session,
              state: published,
              voices: tracked,
              evalCapture: voices.evalCapture,
            }),
          ),
        ),
      ),
      bestEffort("Could not announce the listener state"),
    );

  const transition = (change: (current: ListenerState) => ListenerState) =>
    SynchronizedRef.updateEffect(state, (current) =>
      Effect.gen(function* () {
        const nowMs = yield* Clock.currentTimeMillis;
        const next = withPauseAccounting(change(current), nowMs);
        const reportDeepgram = next.published === "paused" && !next.deepgramDropReported;

        yield* Effect.when(announce(next.published), () => next.published !== current.published);
        yield* Effect.when(
          captureListenerDropped({ call, reason: "deepgram" }),
          () => reportDeepgram,
        );

        return reportDeepgram ? { ...next, deepgramDropReported: true } : next;
      }),
    );

  const trackContext: LiveTrackContext = {
    call,
    session,
    listen,
    writer,
    record,
    stopping,
    voices,
    trackStarted: (trackSid) => transition(withTrackStarted(trackSid)),
    trackState: (trackSid, socket) => transition(withTrackSocket(trackSid, socket)),
  };

  const pendingUnsubscribe = (trackSid: string) =>
    Effect.map(Ref.get(unsubscribed), HashMap.get(trackSid));

  const trackEnded = (trackSid: string, unsubscribe: Deferred.Deferred<void>) =>
    Ref.update(unsubscribed, (pending) =>
      Option.exists(HashMap.get(pending, trackSid), (current) => current === unsubscribe)
        ? HashMap.remove(pending, trackSid)
        : pending,
    ).pipe(Effect.zipRight(transition(withoutTrack(trackSid))));

  const trackSubscribed = Effect.fn("calls.listener.trackSubscribed")(function* (
    subscribed: Extract<RoomSessionEvent, { _tag: "trackSubscribed" }>,
  ) {
    const running = yield* FiberMap.get(tracks, subscribed.trackSid).pipe(Effect.option);
    const windingDown = yield* pendingUnsubscribe(subscribed.trackSid).pipe(
      Effect.flatMap(Option.match({ onNone: () => Effect.succeed(true), onSome: Deferred.isDone })),
    );

    if (Option.isSome(running) && !windingDown) return yield* subscribed.audio.release;

    yield* FiberMap.remove(tracks, subscribed.trackSid);

    const unsubscribe = yield* Deferred.make<void>();

    yield* Ref.update(unsubscribed, HashMap.set(subscribed.trackSid, unsubscribe));
    yield* FiberMap.run(
      tracks,
      subscribed.trackSid,
      runLiveTrack({ context: trackContext, event: subscribed, unsubscribe }).pipe(
        Effect.catchAllCause((cause) => Effect.logWarning("A track listener failed", cause)),
        Effect.ensuring(trackEnded(subscribed.trackSid, unsubscribe)),
      ),
    );
  });

  const trackUnsubscribed = Effect.fn("calls.listener.trackUnsubscribed")(function* (
    trackSid: string,
  ) {
    const pending = yield* pendingUnsubscribe(trackSid);
    const running = yield* FiberMap.get(tracks, trackSid).pipe(Effect.option);

    yield* Option.match(pending, {
      onNone: () => Effect.void,
      onSome: (unsubscribe) => Deferred.succeed(unsubscribe, undefined),
    });
    yield* Option.match(running, {
      onNone: () => Effect.void,
      onSome: (fiber) =>
        Effect.sleep(TRACK_UNSUBSCRIBE_GRACE).pipe(
          Effect.zipRight(Fiber.interrupt(fiber)),
          Effect.forkScoped,
        ),
    });
  });

  const handleEvent = (event: RoomSessionEvent) =>
    Match.value(event).pipe(
      Match.tag("trackSubscribed", trackSubscribed),
      Match.tag("trackUnsubscribed", ({ trackSid }) => trackUnsubscribed(trackSid)),
      Match.tag("participantConnected", ({ identity, kind, attributes }) =>
        presence.recheck.pipe(
          Effect.zipRight(away.update(identity, attributes)),
          Effect.zipRight(voices.candidates.refresh),
          Effect.zipRight(
            Effect.all([SynchronizedRef.get(state), record.current, voices.modes.snapshot]).pipe(
              Effect.flatMap(([{ published }, offRecord, tracked]) =>
                welcomeParticipant({
                  session,
                  callId: call.callId,
                  identity,
                  kind,
                  state: published,
                  voices: tracked,
                  evalCapture: voices.evalCapture,
                  offRecord,
                  timelineOriginMs: listen.timelineOriginMs,
                }),
              ),
              bestEffort("Could not welcome a participant"),
              Effect.zipRight(Effect.when(greet(identity), () => isGreetedKind(kind))),
              Effect.forkScoped,
            ),
          ),
        ),
      ),
      Match.tag("participantAttributesChanged", ({ identity, attributes }) =>
        away.update(identity, attributes),
      ),
      Match.tag("participantDisconnected", ({ identity }) =>
        away.leave(identity).pipe(Effect.zipRight(presence.recheck)),
      ),
      Match.tag("recordChanged", () => record.recheck),
      Match.orElse(() => Effect.void),
    );

  yield* announce("listening");
  yield* voices.modes.changes.pipe(
    Stream.drop(1),
    Stream.runForEach(() =>
      SynchronizedRef.get(state).pipe(Effect.flatMap(({ published }) => announce(published))),
    ),
    Effect.forkScoped,
  );
  yield* Effect.transposeMapOption(call.circle, (circleCall) =>
    Effect.fork(
      runLiveMinutes({
        call: circleCall,
        session,
        listen,
        roster: circleMembers,
        away,
        offRecord: record.offRecord,
      }),
    ),
  );
  yield* session.remoteIdentities.pipe(
    Effect.map(Array.filter(({ kind }) => isGreetedKind(kind))),
    Effect.flatMap((present) =>
      Effect.forEach(present, ({ identity }) => greet(identity), { discard: true }),
    ),
    Effect.forkScoped,
  );

  return yield* Effect.raceFirst(
    session.events.pipe(
      Stream.takeUntil((event) => event._tag === "disconnected"),
      Stream.runForEach(handleEvent),
      Effect.as<ListenerExitReason>("room"),
    ),
    presence.emptied.pipe(Effect.as<ListenerExitReason>("room_empty")),
  );
});

interface ListenWhileHoldingLeaseOptions {
  readonly call: ListeningCall;
  readonly redispatch: Ref.Ref<Option.Option<ListenerRedispatch>>;
}

const listenWhileHoldingLease = Effect.fn("calls.listener.run")(function* ({
  call,
  redispatch,
}: ListenWhileHoldingLeaseOptions) {
  const rooms = yield* CallRoomSessions;

  const { lost: leaseLost } = yield* holdLease(call.callId);
  const startedAtMs = yield* Clock.currentTimeMillis;
  const runId = createId();
  const opened = yield* Effect.acquireRelease(
    openListenSession({ callId: call.callId, runId, nowMs: startedAtMs }),
    (_opened, exit) => Effect.when(abandonListenSession(runId), () => Exit.isFailure(exit)),
  );
  const listen: OpenedListenSession = { ...opened, runId, startedAtMs };
  const join = yield* mintListenerJoin({ call: { id: call.callId, roomName: call.roomName } });

  yield* evictStaleListener({ roomName: call.roomName, callId: call.callId }).pipe(
    Effect.catchTag("LiveKitError", () => Effect.void),
  );

  const circleMembers = yield* Effect.transposeMapOption(call.circle, ({ teamId }) =>
    loadCircleMembers(teamId),
  ).pipe(
    Effect.map(Option.getOrElse(() => Array.empty<CircleMember>())),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not load the circle's members", cause).pipe(
        Effect.as<ReadonlyArray<CircleMember>>([]),
      ),
    ),
  );
  const session = yield* rooms.connect({ url: join.url, token: join.token });
  const record = yield* watchOffRecord(call.callId);
  const away = yield* makeAwayTracker;
  const writer = yield* makeSegmentWriter({ call, session, listen, circleMembers, away });
  const voices = yield* makeMeetingVoices({
    call,
    session,
    timelineOriginMs: listen.timelineOriginMs,
  });
  const state = yield* SynchronizedRef.make(INITIAL_STATE);
  const stopping = yield* Deferred.make<void>();
  const tracks = yield* FiberMap.make<string>();

  const identities = yield* session.remoteIdentities;

  yield* captureListenerStarted({
    call,
    tracks: Array.filter(identities, ({ microphone }) => microphone).length,
  });

  yield* Effect.raceFirst(
    listenForEvents({
      call,
      session,
      listen,
      writer,
      state,
      stopping,
      tracks,
      circleMembers,
      away,
      record,
      voices,
    }),
    Effect.raceFirst(
      drainRequested.pipe(Effect.as<ListenerExitReason>("worker_shutdown")),
      leaseLost,
    ),
  ).pipe(
    Effect.onExit((exit) =>
      finishListening({ call, session, listen, writer, state, stopping, tracks, exit, redispatch }),
    ),
  );
});

export const listenToCall = Effect.fn("calls.listener.listen")(function* (callId: string) {
  yield* Effect.annotateCurrentSpan("call.id", callId);

  const call = yield* loadListenerCall(callId);

  if (Option.isNone(call)) {
    return yield* Effect.logInfo("Skipped listening to a call that isn't live");
  }

  const enabled = yield* callsLiveEnabled({
    organizationId: call.value.organizationId,
    userId: call.value.createdByUserId,
  });

  if (!enabled) return yield* Effect.logInfo("Skipped listening because live calls are off");

  const redispatch = yield* Ref.make(Option.none<ListenerRedispatch>());

  yield* listenWhileHoldingLease({ call: call.value, redispatch }).pipe(
    Effect.scoped,
    Effect.catchTags({
      MutexLockAlreadyHeldError: () => Effect.logInfo("Another listener holds this call"),
      CallNotLiveError: () => Effect.logInfo("Skipped listening to a call that just ended"),
    }),
    Effect.ensuring(redispatchListener({ callId, redispatch })),
  );
});
