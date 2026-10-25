import type { AnalyticsService } from "@reintersect/effect/services";
import type { RedisClientService } from "@reintersect/effect/services/redis";
import type {
  ListeningCall,
  OffRecordWatch,
  OpenedListenSession,
  RoomSession,
  RoomSessionEvent,
  SegmentWriter,
  TrackSocketState,
} from "./types";
import type { MeetingVoices } from "./voiceTypes";
import { type Deferred, Effect, Option, Ref, Stream } from "effect";
import { makeInterimPublisher } from "./fanout";
import { loadTrackParticipant } from "./listenerLoad";
import { makeRoomPreconnect, stampArrival, withPreconnect } from "./preconnect";
import { transcribeOnRecord } from "./record";
import { runTrackTranscription } from "./trackStream";
import { makeTrackVoice, voicedPass } from "./trackVoice";

type ListenerStateServices = AnalyticsService | RedisClientService;

export interface LiveTrackContext {
  readonly call: ListeningCall;
  readonly session: RoomSession;
  readonly listen: OpenedListenSession;
  readonly writer: SegmentWriter;
  readonly record: OffRecordWatch;
  readonly stopping: Deferred.Deferred<void>;
  readonly voices: MeetingVoices;
  readonly trackStarted: (trackSid: string) => Effect.Effect<void, never, ListenerStateServices>;
  readonly trackState: (
    trackSid: string,
    socket: TrackSocketState,
  ) => Effect.Effect<void, never, ListenerStateServices>;
}

export interface RunLiveTrackOptions {
  readonly context: LiveTrackContext;
  readonly event: Extract<RoomSessionEvent, { _tag: "trackSubscribed" }>;
  readonly unsubscribe: Deferred.Deferred<void>;
}

export const runLiveTrack = Effect.fn("calls.listener.track")(function* ({
  context,
  event,
  unsubscribe,
}: RunLiveTrackOptions) {
  const { call, session, listen, writer, record, stopping, voices } = context;

  yield* Effect.addFinalizer(() => event.audio.release);

  const participant = yield* loadTrackParticipant({
    callId: call.callId,
    identity: event.participantIdentity,
  });

  if (Option.isNone(participant)) {
    return yield* Effect.logWarning("Skipped a track from someone who isn't on the call", {
      trackSid: event.trackSid,
    });
  }

  const track = {
    trackSid: event.trackSid,
    participantId: participant.value.participantId,
    participantIdentity: event.participantIdentity,
    name: participant.value.name,
  };
  const interims = yield* makeInterimPublisher({
    session,
    callId: call.callId,
    trackSid: event.trackSid,
  });
  const voice = yield* makeTrackVoice({
    meeting: voices,
    track,
    owner: participant.value.owner,
    roomDevice: participant.value.roomDevice,
    publishInterim: interims.offer,
    write: writer.offer,
  });

  const preconnect = yield* makeRoomPreconnect({
    callId: call.callId,
    identity: event.participantIdentity,
  });
  const heardSinceSubscribed = yield* Effect.map(record.offRecord, (offRecord) => !offRecord);

  yield* Effect.unless(event.audio.release, () => heardSinceSubscribed);

  const firstPass = yield* Ref.make(true);
  const fromNow = stampArrival({
    audio: event.audio.fromNow,
    timelineOriginMs: listen.timelineOriginMs,
  });
  const opening = heardSinceSubscribed
    ? stampArrival({
        audio: event.audio.sinceSubscribed,
        timelineOriginMs: listen.timelineOriginMs,
        heldSinceMs: event.audio.subscribedAtMs,
      })
    : fromNow;
  const firstAudio = participant.value.roomDevice
    ? withPreconnect({
        live: opening,
        preconnect: preconnect.take,
        timelineOriginMs: listen.timelineOriginMs,
      })
    : opening;
  const audio = Stream.unwrap(
    Effect.map(Ref.getAndSet(firstPass, false), (first) => (first ? firstAudio : fromNow)),
  );

  yield* context.trackStarted(event.trackSid);
  yield* transcribeOnRecord({
    record,
    stops: [stopping, unsubscribe],
    transcribe: (stop) =>
      voicedPass({
        voice,
        transcribe: runTrackTranscription({
          track,
          audio: voice.audio(audio),
          stop,
          keyterms: participant.value.keyterms,
          timelineOriginMs: listen.timelineOriginMs,
          onResult: voice.onResult,
          onState: (socket) => context.trackState(event.trackSid, socket),
        }),
      }).pipe(
        Effect.zipRight(
          Effect.whenEffect(context.trackState(event.trackSid, "open"), record.offRecord),
        ),
      ),
  });
}, Effect.scoped);
