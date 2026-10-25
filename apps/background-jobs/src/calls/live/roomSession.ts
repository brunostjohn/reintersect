import type * as RtcNode from "@livekit/rtc-node";
import type {
  RoomIdentity,
  RoomParticipantKind,
  RoomPublishOptions,
  RoomSession,
  RoomSessionConnectOptions,
  RoomSessionEvent,
} from "./types";
import { parseCallIdentity } from "@reintersect/effect/calls";
import { CALL_RECORD_TOPIC } from "@reintersect/effect/schema/callLive";
import {
  Array,
  type Clock,
  Duration,
  Effect,
  Option,
  pipe,
  Queue,
  Schema,
  Stream,
  SynchronizedRef,
} from "effect";
import { loadRtcNode } from "#assets/runtimeCheck";

const AUDIO_SAMPLE_RATE = 16_000;
const AUDIO_CHANNELS = 1;
const CONNECT_TIMEOUT = Duration.seconds(20);

export class RoomSessionError extends Schema.TaggedError<RoomSessionError>()("RoomSessionError", {
  reason: Schema.Literal("connect", "publish", "disconnected"),
  message: Schema.String,
}) {}

type Rtc = typeof RtcNode;

const personKind = (identity: string) =>
  pipe(
    parseCallIdentity(identity),
    Option.flatMap(({ kind }) =>
      kind === "agent" || kind === "voice" ? Option.none() : Option.some<RoomParticipantKind>(kind),
    ),
  );

const isMicrophone = (rtc: Rtc, publication: RtcNode.TrackPublication) =>
  publication.kind === rtc.TrackKind.KIND_AUDIO &&
  publication.source === rtc.TrackSource.SOURCE_MICROPHONE;

const openAudio = (rtc: Rtc, track: RtcNode.Track) =>
  new rtc.AudioStream(track, { sampleRate: AUDIO_SAMPLE_RATE, numChannels: AUDIO_CHANNELS });

const audioFrames = (evaluate: () => RtcNode.AudioStream) =>
  Stream.fromReadableStream({
    evaluate,
    onError: () =>
      new RoomSessionError({ reason: "disconnected", message: "The track audio stream failed" }),
  }).pipe(
    Stream.map((frame) => frame.data),
    Stream.catchTag("RoomSessionError", (error) =>
      Stream.fromEffect(Effect.logWarning(error.message)).pipe(Stream.drain),
    ),
  );

interface TrackAudioOptions {
  readonly rtc: Rtc;
  readonly track: RtcNode.Track;
  readonly subscribedAtMs: number;
}

const trackAudio = ({ rtc, track, subscribedAtMs }: TrackAudioOptions) => {
  const fromNow = audioFrames(() => openAudio(rtc, track));

  return Option.match(Option.liftThrowable(openAudio)(rtc, track), {
    onNone: () => ({ subscribedAtMs, sinceSubscribed: fromNow, fromNow, release: Effect.void }),
    onSome: (opened) => ({
      subscribedAtMs,
      sinceSubscribed: audioFrames(() => opened),
      fromNow,
      release: Effect.promise(() => opened.cancel()).pipe(
        Effect.unless(() => opened.locked),
        Effect.asVoid,
      ),
    }),
  });
};

interface SubscribedTrackOptions {
  readonly rtc: Rtc;
  readonly track: RtcNode.Track;
  readonly publication: RtcNode.RemoteTrackPublication;
  readonly participant: RtcNode.RemoteParticipant;
  readonly clock: Clock.Clock;
}

const subscribedTrack = ({ rtc, track, publication, participant, clock }: SubscribedTrackOptions) =>
  pipe(
    Option.liftPredicate(publication, (candidate) => isMicrophone(rtc, candidate)),
    Option.flatMap(() => personKind(participant.identity)),
    Option.flatMap(() => Option.fromNullable(publication.sid ?? track.sid)),
    Option.map(
      (trackSid): RoomSessionEvent => ({
        _tag: "trackSubscribed",
        trackSid,
        participantIdentity: participant.identity,
        name: participant.name ?? participant.identity,
        audio: trackAudio({ rtc, track, subscribedAtMs: clock.unsafeCurrentTimeMillis() }),
      }),
    ),
  );

const personTrackSid = (
  rtc: Rtc,
  publication: RtcNode.TrackPublication,
  participant: RtcNode.Participant,
) =>
  pipe(
    Option.liftPredicate(publication, (candidate) => isMicrophone(rtc, candidate)),
    Option.flatMap(() => personKind(participant.identity)),
    Option.flatMap(() => Option.fromNullable(publication.sid)),
  );

const attributesEvent = (participant: RtcNode.Participant) =>
  Option.map(
    personKind(participant.identity),
    (): RoomSessionEvent => ({
      _tag: "participantAttributesChanged",
      identity: participant.identity,
      attributes: { ...participant.attributes },
    }),
  );

interface ListenOptions {
  readonly rtc: Rtc;
  readonly room: RtcNode.Room;
  readonly events: Queue.Queue<RoomSessionEvent>;
  readonly clock: Clock.Clock;
}

const trackEvent =
  (tag: "trackUnsubscribed" | "trackMuted" | "trackUnmuted") =>
  (trackSid: string): RoomSessionEvent => ({ _tag: tag, trackSid });

const listen = ({ rtc, room, events, clock }: ListenOptions) => {
  const push = (event: Option.Option<RoomSessionEvent>) =>
    Option.map(event, (value) => Queue.unsafeOffer(events, value));

  room.on(rtc.RoomEvent.TrackSubscribed, (track, publication, participant) =>
    push(subscribedTrack({ rtc, track, publication, participant, clock })),
  );
  room.on(rtc.RoomEvent.TrackUnsubscribed, (_track, publication, participant) =>
    push(
      Option.map(personTrackSid(rtc, publication, participant), trackEvent("trackUnsubscribed")),
    ),
  );
  room.on(rtc.RoomEvent.TrackMuted, (publication, participant) =>
    push(Option.map(personTrackSid(rtc, publication, participant), trackEvent("trackMuted"))),
  );
  room.on(rtc.RoomEvent.TrackUnmuted, (publication, participant) =>
    push(Option.map(personTrackSid(rtc, publication, participant), trackEvent("trackUnmuted"))),
  );
  room.on(rtc.RoomEvent.ParticipantConnected, (participant) =>
    push(
      Option.map(
        personKind(participant.identity),
        (kind): RoomSessionEvent => ({
          _tag: "participantConnected",
          identity: participant.identity,
          kind,
          name: participant.name ?? participant.identity,
          attributes: { ...participant.attributes },
        }),
      ),
    ),
  );
  room.on(rtc.RoomEvent.ParticipantAttributesChanged, (_changed, participant) =>
    push(attributesEvent(participant)),
  );
  room.on(rtc.RoomEvent.ParticipantDisconnected, (participant) =>
    push(
      Option.map(
        personKind(participant.identity),
        (): RoomSessionEvent => ({
          _tag: "participantDisconnected",
          identity: participant.identity,
        }),
      ),
    ),
  );
  room.on(rtc.RoomEvent.DataReceived, (_payload, participant, _kind, topic) =>
    push(
      Option.liftPredicate<RoomSessionEvent>(
        { _tag: "recordChanged" },
        () => participant === undefined && topic === CALL_RECORD_TOPIC,
      ),
    ),
  );
  room.on(rtc.RoomEvent.Disconnected, (reason) =>
    push(
      Option.some<RoomSessionEvent>({
        _tag: "disconnected",
        reason: rtc.DisconnectReason[reason] ?? "UNKNOWN",
      }),
    ),
  );
};

const alreadyPresent = (room: RtcNode.Room) =>
  Array.filterMap([...room.remoteParticipants.values()], (participant) =>
    attributesEvent(participant),
  );

const alreadySubscribed = ({ rtc, room, clock }: Omit<ListenOptions, "events">) =>
  Array.flatMap([...room.remoteParticipants.values()], (participant) =>
    Array.filterMap([...participant.trackPublications.values()], (publication) =>
      pipe(
        Option.fromNullable(publication.subscribed ? publication.track : undefined),
        Option.flatMap((track) => subscribedTrack({ rtc, track, publication, participant, clock })),
      ),
    ),
  );

const remoteIdentities = (rtc: Rtc, room: RtcNode.Room) =>
  Array.filterMap(
    [...room.remoteParticipants.values()],
    (participant): Option.Option<RoomIdentity> =>
      Option.map(personKind(participant.identity), (kind) => ({
        identity: participant.identity,
        kind,
        microphone: Array.some([...participant.trackPublications.values()], (publication) =>
          isMicrophone(rtc, publication),
        ),
      })),
  );

const publishData = (room: RtcNode.Room, options: RoomPublishOptions) =>
  pipe(
    Option.fromNullable(room.localParticipant),
    Option.match({
      onNone: () =>
        Effect.fail(
          new RoomSessionError({ reason: "publish", message: "The listener is not in the room" }),
        ),
      onSome: (local) =>
        Effect.tryPromise({
          try: () =>
            local.publishData(new TextEncoder().encode(JSON.stringify(options.payload)), {
              reliable: true,
              topic: options.topic,
              destination_identities: options.destinationIdentities
                ? [...options.destinationIdentities]
                : undefined,
            }),
          catch: () =>
            new RoomSessionError({ reason: "publish", message: "Publishing to the room failed" }),
        }),
    }),
  );

export class CallRoomSessions extends Effect.Service<CallRoomSessions>()(
  "@reintersect/background-jobs/CallRoomSessions",
  {
    scoped: Effect.gen(function* () {
      const loaded = yield* SynchronizedRef.make(Option.none<Rtc>());

      const runtime = SynchronizedRef.modifyEffect(
        loaded,
        Option.match({
          onSome: (rtc) => Effect.succeed([rtc, Option.some(rtc)] as const),
          onNone: () => Effect.map(loadRtcNode, (rtc) => [rtc, Option.some(rtc)] as const),
        }),
      ).pipe(
        Effect.catchTag("RtcNodeUnavailableError", (error) =>
          Effect.fail(new RoomSessionError({ reason: "connect", message: error.message })),
        ),
      );

      yield* Effect.addFinalizer(() =>
        SynchronizedRef.get(loaded).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: (rtc) => Effect.promise(() => rtc.dispose()),
            }),
          ),
          Effect.catchAllCause((cause) =>
            Effect.logWarning("Could not dispose the LiveKit runtime", cause),
          ),
        ),
      );

      const connect = Effect.fn("calls.live.roomConnect")(function* ({
        url,
        token,
      }: RoomSessionConnectOptions) {
        const rtc = yield* runtime;
        const clock = yield* Effect.clock;
        const events = yield* Queue.unbounded<RoomSessionEvent>();

        const room = yield* Effect.acquireRelease(
          Effect.sync(() => {
            const created = new rtc.Room();

            listen({ rtc, room: created, events, clock });

            return created;
          }),
          (created) =>
            Effect.promise(() => created.disconnect()).pipe(
              Effect.catchAllCause((cause) =>
                Effect.logDebug("The listener room did not disconnect cleanly", cause),
              ),
              Effect.zipRight(Effect.sync(() => created.removeAllListeners())),
              Effect.zipRight(Queue.shutdown(events)),
            ),
        );

        yield* Effect.tryPromise({
          try: () => room.connect(url, token, { autoSubscribe: true, dynacast: true }),
          catch: () =>
            new RoomSessionError({ reason: "connect", message: "Joining the call room failed" }),
        }).pipe(
          Effect.timeoutFail({
            duration: CONNECT_TIMEOUT,
            onTimeout: () =>
              new RoomSessionError({
                reason: "connect",
                message: "Joining the call room timed out",
              }),
          }),
        );
        yield* Queue.offerAll(events, [
          ...alreadyPresent(room),
          ...alreadySubscribed({ rtc, room, clock }),
        ]);

        const session: RoomSession = {
          events: Stream.fromQueue(events),
          publish: (options) => publishData(room, options),
          remoteIdentities: Effect.sync(() => remoteIdentities(rtc, room)),
        };

        return session;
      });

      return { connect };
    }),
  },
) {}
