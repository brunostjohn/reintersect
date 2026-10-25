import type {
  CallAgendaWire,
  CallHeadlineWire,
  CallListenerState,
  CallRecordWire,
  CallTopicsWire,
  CallTranscriptSegmentWire,
  CallVoiceTrackWire,
} from "@reintersect/effect/schema/callLive";
import type {
  CallEcho,
  CallMoment,
  LiveSegmentDraft,
  LiveTranscriptSegment,
  OffRecordState,
  RoomParticipantKind,
  RoomSession,
} from "./types";
import { CALL_LIVE_WINDOW_MS } from "@reintersect/effect/calls";
import {
  CALL_AGENDA_TOPIC,
  CALL_ECHO_TOPIC,
  CALL_HEADLINE_TOPIC,
  CALL_LISTENER_TOPIC,
  CALL_MOMENT_TOPIC,
  CALL_RECORD_TOPIC,
  CALL_SPEAKER_TOPIC,
  CALL_TOPICS_TOPIC,
  CALL_TRANSCRIPT_SEGMENT_TOPIC,
  CallAgendaWire as CallAgendaWireSchema,
  CallEchoWire,
} from "@reintersect/effect/schema/callLive";
import { Array, Clock, Duration, Effect, Option, Queue, Ref, Schema, Stream } from "effect";
import { withCallEventSpan } from "./eventSpan";
import { readHeadline } from "./headlineStore";
import { listMoments } from "./momentStore";
import { guestSpeakerWire } from "./speakerView";
import { listenerWire, readLiveWindow, readSpeakers } from "./window";

const INTERIM_INTERVAL = Duration.millis(500);
const INTERIM_SEQ = -1;

export const bestEffort =
  (message: string) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(
      Effect.asVoid,
      Effect.catchAllCause((cause) => Effect.logWarning(message, cause)),
    );

export const memberIdentitiesOf = (session: RoomSession) =>
  session.remoteIdentities.pipe(
    Effect.map(
      Array.filterMap(({ identity, kind }) =>
        Option.liftPredicate(identity, () => kind === "member"),
      ),
    ),
  );

const segmentWire = (segment: LiveTranscriptSegment): CallTranscriptSegmentWire => ({
  id: segment.id,
  seq: segment.seq,
  participantIdentity: segment.participantIdentity,
  name: segment.name,
  startMs: segment.startMs,
  endMs: segment.endMs,
  text: segment.text,
  final: segment.final,
});

const interimWire = (draft: LiveSegmentDraft): CallTranscriptSegmentWire => ({
  id: draft.id,
  seq: INTERIM_SEQ,
  participantIdentity: draft.participantIdentity,
  name: draft.name,
  startMs: draft.startMs,
  endMs: draft.endMs,
  text: draft.text,
  final: false,
});

export interface PublishSegmentOptions {
  readonly session: RoomSession;
  readonly segment: LiveTranscriptSegment;
  readonly destinationIdentities?: ReadonlyArray<string>;
}

export const publishSegment = ({
  session,
  segment,
  destinationIdentities,
}: PublishSegmentOptions) =>
  session.publish({
    topic: CALL_TRANSCRIPT_SEGMENT_TOPIC,
    payload: segmentWire(segment),
    destinationIdentities,
  });

export interface PublishListenerStateOptions {
  readonly session: RoomSession;
  readonly state: CallListenerState;
  readonly voices?: ReadonlyArray<CallVoiceTrackWire>;
  readonly evalCapture?: boolean;
  readonly destinationIdentities?: ReadonlyArray<string>;
}

export const publishListenerState = ({
  session,
  state,
  voices,
  evalCapture,
  destinationIdentities,
}: PublishListenerStateOptions) =>
  session.publish({
    topic: CALL_LISTENER_TOPIC,
    payload: listenerWire({ state, voices, evalCapture }),
    destinationIdentities,
  });

export interface PublishEchoOptions {
  readonly session: RoomSession;
  readonly echo: CallEcho;
  readonly memberIdentities: ReadonlyArray<string>;
}

export const publishEcho = Effect.fn("calls.live.publishEcho")(function* ({
  session,
  echo,
  memberIdentities,
}: PublishEchoOptions) {
  if (!Array.isNonEmptyReadonlyArray(memberIdentities)) return;

  const payload = yield* Schema.encode(CallEchoWire)(echo).pipe(Effect.orDie);

  yield* session.publish({
    topic: CALL_ECHO_TOPIC,
    payload,
    destinationIdentities: memberIdentities,
  });
});

export interface PublishMomentOptions {
  readonly session: RoomSession;
  readonly moment: CallMoment;
  readonly memberIdentities: ReadonlyArray<string>;
}

export const publishMoment = Effect.fn("calls.live.publishMoment")(function* ({
  session,
  moment,
  memberIdentities,
}: PublishMomentOptions) {
  if (!Array.isNonEmptyReadonlyArray(memberIdentities)) return;

  yield* session.publish({
    topic: CALL_MOMENT_TOPIC,
    payload: moment,
    destinationIdentities: memberIdentities,
  });
});

export interface PublishHeadlineOptions {
  readonly session: RoomSession;
  readonly headline: CallHeadlineWire;
  readonly destinationIdentities: ReadonlyArray<string>;
}

export const publishHeadline = Effect.fn("calls.live.publishHeadline")(function* ({
  session,
  headline,
  destinationIdentities,
}: PublishHeadlineOptions) {
  if (!Array.isNonEmptyReadonlyArray(destinationIdentities)) return;

  yield* session.publish({ topic: CALL_HEADLINE_TOPIC, payload: headline, destinationIdentities });
});

export interface PublishAgendaOptions {
  readonly session: RoomSession;
  readonly agenda: CallAgendaWire;
  readonly memberIdentities: ReadonlyArray<string>;
}

export const publishAgenda = Effect.fn("calls.live.publishAgenda")(function* ({
  session,
  agenda,
  memberIdentities,
}: PublishAgendaOptions) {
  if (!Array.isNonEmptyReadonlyArray(memberIdentities)) return;

  const payload = yield* Schema.encode(CallAgendaWireSchema)(agenda).pipe(Effect.orDie);

  yield* session.publish({
    topic: CALL_AGENDA_TOPIC,
    payload,
    destinationIdentities: memberIdentities,
  });
});

export interface PublishTopicsOptions {
  readonly session: RoomSession;
  readonly topics: CallTopicsWire;
  readonly memberIdentities: ReadonlyArray<string>;
}

export const publishTopics = Effect.fn("calls.live.publishTopics")(function* ({
  session,
  topics,
  memberIdentities,
}: PublishTopicsOptions) {
  if (!Array.isNonEmptyReadonlyArray(memberIdentities)) return;

  yield* session.publish({
    topic: CALL_TOPICS_TOPIC,
    payload: topics,
    destinationIdentities: memberIdentities,
  });
});

interface ReplaySpeakersOptions {
  readonly session: RoomSession;
  readonly callId: string;
  readonly identity: string;
  readonly kind: RoomParticipantKind;
}

const replaySpeakers = Effect.fn("calls.live.replaySpeakers")(function* ({
  session,
  callId,
  identity,
  kind,
}: ReplaySpeakersOptions) {
  const speakers = yield* readSpeakers(callId);

  yield* Effect.forEach(
    speakers,
    (speaker) =>
      session.publish({
        topic: CALL_SPEAKER_TOPIC,
        payload: kind === "member" ? speaker : guestSpeakerWire(speaker),
        destinationIdentities: [identity],
      }),
    { discard: true },
  );
});

interface ReplayMemberStateOptions {
  readonly session: RoomSession;
  readonly callId: string;
  readonly identity: string;
}

const replayMemberState = Effect.fn("calls.live.replayMemberState")(function* ({
  session,
  callId,
  identity,
}: ReplayMemberStateOptions) {
  const destinationIdentities = [identity];

  const headline = yield* readHeadline(callId);
  const moments = yield* listMoments(callId);

  yield* Option.match(headline, {
    onNone: () => Effect.void,
    onSome: (current) => publishHeadline({ session, headline: current, destinationIdentities }),
  });
  yield* Effect.forEach(
    moments,
    (moment) => publishMoment({ session, moment, memberIdentities: destinationIdentities }),
    { discard: true },
  );
});

export interface WelcomeParticipantOptions {
  readonly session: RoomSession;
  readonly callId: string;
  readonly identity: string;
  readonly kind: RoomParticipantKind;
  readonly state: CallListenerState;
  readonly voices: ReadonlyArray<CallVoiceTrackWire>;
  readonly evalCapture?: boolean;
  readonly offRecord: Option.Option<OffRecordState>;
  readonly timelineOriginMs: number;
}

export const welcomeParticipant = Effect.fn("calls.live.welcomeParticipant")(function* ({
  session,
  callId,
  identity,
  kind,
  state,
  voices,
  evalCapture,
  offRecord,
  timelineOriginMs,
}: WelcomeParticipantOptions) {
  const destinationIdentities = [identity];

  yield* publishListenerState({ session, state, voices, evalCapture, destinationIdentities });
  yield* replaySpeakers({ session, callId, identity, kind });
  yield* Option.match(offRecord, {
    onNone: () => Effect.void,
    onSome: ({ since, byName }) =>
      session.publish({
        topic: CALL_RECORD_TOPIC,
        payload: { offRecord: true, since, byName } satisfies CallRecordWire,
        destinationIdentities,
      }),
  });

  const nowMs = yield* Clock.currentTimeMillis;
  const window = yield* readLiveWindow(callId, {
    sinceMs: nowMs - timelineOriginMs - CALL_LIVE_WINDOW_MS,
  });

  yield* Effect.forEach(
    window,
    (segment) => publishSegment({ session, segment, destinationIdentities }),
    { discard: true },
  );
  yield* Effect.when(replayMemberState({ session, callId, identity }), () => kind === "member");
});

export interface InterimPublisherOptions {
  readonly session: RoomSession;
  readonly callId: string;
  readonly trackSid: string;
}

export const makeInterimPublisher = Effect.fn("calls.live.makeInterimPublisher")(function* ({
  session,
  callId,
  trackSid,
}: InterimPublisherOptions) {
  yield* Effect.annotateCurrentSpan({ "call.id": callId, "call.track_sid": trackSid });

  const pending = yield* Queue.sliding<LiveSegmentDraft>(1);
  const lastFinalId = yield* Ref.make(Option.none<string>());

  const publish = Effect.fnUntraced(function* (draft: LiveSegmentDraft) {
    const finalized = yield* Ref.get(lastFinalId);

    if (Option.contains(finalized, draft.id)) return;

    yield* session.publish({ topic: CALL_TRANSCRIPT_SEGMENT_TOPIC, payload: interimWire(draft) });
  }, withCallEventSpan("calls.live.publishInterim"));

  yield* Stream.fromQueue(pending).pipe(
    Stream.throttle({ cost: () => 1, units: 1, duration: INTERIM_INTERVAL, strategy: "shape" }),
    Stream.runForEach((draft) =>
      publish(draft).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logDebug("Could not publish an interim line", cause),
        ),
      ),
    ),
    Effect.forkScoped,
  );

  return {
    offer: (draft: LiveSegmentDraft) =>
      draft.final
        ? Ref.set(lastFinalId, Option.some(draft.id))
        : Queue.offer(pending, draft).pipe(Effect.asVoid),
  };
});
