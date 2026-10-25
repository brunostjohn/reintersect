import type { DiarizationSession } from "./diarizedTrack";
import type { LiveSegmentDraft, LiveTrack } from "./types";
import type { MeetingVoices, TimedFrame, TrackVoice, VoiceOwner } from "./voiceTypes";
import { isTransientVoiceServiceError } from "@reintersect/effect/services";
import {
  Chunk,
  Clock,
  Deferred,
  Duration,
  Effect,
  Fiber,
  Mailbox,
  Option,
  Queue,
  Ref,
  Schedule,
  Stream,
} from "effect";
import { attributeFinal, runDiarization, withDominantVoice } from "./diarizedTrack";
import { makeEnrollTap } from "./enrollTap";
import { makeEvalSpool, spoolAudio } from "./evalCapture";
import { concatPcm } from "./pcmRing";
import { makeRoomBuffer } from "./roomBuffer";
import { DIARIZATION_STABLE_STREAM_MS, DIARIZED_FINAL_HOLD_MS } from "./voiceThresholds";

const FRAME_BATCH = 10;
const FRAME_BATCH_WINDOW = Duration.millis(100);
const DIARIZATION_FRAME_BACKLOG = 600;
const FINALS_DRAIN = Duration.seconds(4);
const DIARIZATION_DRAIN = Duration.seconds(8);
const ENROLL_BACKLOG = 4;

const DIARIZATION_RETRY = Schedule.exponential(Duration.seconds(2)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(4)),
);

type DiarizationOutcome = "finished" | "dropped";

const mergeFrames = (frames: Chunk.Chunk<TimedFrame>) =>
  Chunk.head(frames).pipe(
    Option.map(
      (first): TimedFrame => ({
        atMs: first.atMs,
        wallMs: first.wallMs,
        pcm: concatPcm(Chunk.toReadonlyArray(Chunk.map(frames, ({ pcm }) => pcm))),
      }),
    ),
  );

export interface TrackVoiceOptions {
  readonly meeting: MeetingVoices;
  readonly track: LiveTrack;
  readonly owner: Option.Option<VoiceOwner>;
  readonly roomDevice: boolean;
  readonly publishInterim: (draft: LiveSegmentDraft) => Effect.Effect<void>;
  readonly write: (draft: LiveSegmentDraft) => Effect.Effect<void>;
}

export const makeTrackVoice = Effect.fn("calls.live.trackVoice")(function* ({
  meeting,
  track,
  owner,
  roomDevice,
  publishInterim,
  write,
}: TrackVoiceOptions) {
  const deliver = (draft: LiveSegmentDraft) =>
    publishInterim(draft).pipe(Effect.zipRight(Effect.when(write(draft), () => draft.final)));

  const evalSpool = yield* Effect.when(
    makeEvalSpool({
      callId: meeting.callId,
      participantIdentity: track.participantIdentity,
      trackSid: track.trackSid,
    }),
    () => meeting.evalCapture,
  );
  const captured = (audio: Stream.Stream<TimedFrame>) =>
    Option.match(evalSpool, {
      onNone: () => audio,
      onSome: (spool) => spoolAudio({ audio, spool }),
    });
  const cutEval = Option.match(evalSpool, { onNone: () => Effect.void, onSome: ({ cut }) => cut });

  if (!meeting.enabled) {
    return {
      audio: captured,
      onResult: (draft) => Effect.asVoid(deliver(draft)),
      during: () => Effect.void,
      cut: cutEval,
    } satisfies TrackVoice;
  }

  const device = { participantId: track.participantId, identity: track.participantIdentity };
  const buffer = yield* makeRoomBuffer({
    callId: meeting.callId,
    trackSid: track.trackSid,
    deviceParticipantId: track.participantId,
  });
  const tap = yield* Effect.transposeMapOption(owner, (voiceOwner) =>
    makeEnrollTap({ meeting, deviceIdentity: device.identity, owner: voiceOwner }),
  );
  const ownerPersonId = Effect.transposeMapOption(tap, (enroll) => enroll.ownerPersonId).pipe(
    Effect.orElseSucceed(() => Option.none<string>()),
  );
  const raw = yield* Queue.unbounded<TimedFrame>();
  const frames = yield* Queue.dropping<TimedFrame>(DIARIZATION_FRAME_BACKLOG);
  const current = yield* Ref.make(Option.none<DiarizationSession>());
  const finals = yield* Mailbox.make<LiveSegmentDraft>();
  const flushing = yield* Deferred.make<void>();
  const heard = yield* Queue.sliding<LiveSegmentDraft>(ENROLL_BACKLOG);

  const isMulti = meeting.modes.isMulti(device.identity);

  const route = Effect.fn("calls.live.routeFrames")(function* (batch: TimedFrame) {
    if (yield* isMulti) {
      yield* Queue.offer(frames, batch);
      return yield* buffer.write(batch);
    }

    yield* Option.match(tap, { onNone: () => Effect.void, onSome: ({ pcm }) => pcm(batch) });
  });

  const hold = (draft: LiveSegmentDraft) =>
    Clock.currentTimeMillis.pipe(
      Effect.flatMap((nowMs) =>
        Effect.sleep(
          Duration.millis(
            Math.max(0, draft.endMs + DIARIZED_FINAL_HOLD_MS - (nowMs - meeting.timelineOriginMs)),
          ),
        ),
      ),
      Effect.raceFirst(Deferred.await(flushing)),
    );

  const settleFinal = Effect.fn("calls.live.settleFinal")(
    function* (draft: LiveSegmentDraft) {
      yield* hold(draft);

      const session = yield* Ref.get(current);
      const drafts = yield* attributeFinal({ meeting, device, draft, session });

      yield* Effect.forEach(drafts, write, { discard: true });
    },
    (effect, draft) =>
      effect.pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Could not attribute a room final", cause).pipe(
            Effect.zipRight(write(draft)),
          ),
        ),
      ),
  );

  yield* meeting.modes.register({ deviceIdentity: device.identity, roomDevice });
  yield* Effect.addFinalizer(() => meeting.modes.leave(device.identity));
  yield* Effect.addFinalizer(() => meeting.words.forget(track.trackSid));
  yield* Stream.fromQueue(raw).pipe(
    Stream.groupedWithin(FRAME_BATCH, FRAME_BATCH_WINDOW),
    Stream.filterMap(mergeFrames),
    Stream.runForEach(route),
    Effect.forkScoped,
  );
  yield* Option.match(tap, {
    onNone: () => Effect.void,
    onSome: (enroll) =>
      Stream.fromQueue(heard).pipe(
        Stream.runForEach((draft) => Effect.unlessEffect(enroll.heard(draft), isMulti)),
        Effect.forkScoped,
        Effect.asVoid,
      ),
  });

  const settler = yield* Mailbox.toStream(finals).pipe(
    Stream.runForEach(settleFinal),
    Effect.forkScoped,
  );

  yield* Effect.addFinalizer(() =>
    Deferred.succeed(flushing, undefined).pipe(
      Effect.zipRight(finals.end),
      Effect.zipRight(Fiber.join(settler)),
      Effect.timeout(FINALS_DRAIN),
      Effect.ignore,
    ),
  );

  const personal = Effect.fn("calls.live.personalResult")(function* (draft: LiveSegmentDraft) {
    yield* deliver(draft);

    if (!draft.final) return;

    const personId = yield* ownerPersonId;

    yield* meeting.words.record({
      trackSid: track.trackSid,
      personId: Option.getOrNull(personId),
      words: draft.words ?? [],
    });
    yield* Queue.offer(heard, draft);
  });

  const room = Effect.fn("calls.live.roomResult")(function* (draft: LiveSegmentDraft) {
    if (!draft.final) {
      const session = yield* Ref.get(current);

      return yield* publishInterim(yield* withDominantVoice({ meeting, device, draft, session }));
    }

    yield* publishInterim(draft);
    yield* meeting.words.forget(track.trackSid);
    yield* finals.offer(draft);
  });

  const resumeWithAudio = (ended: Deferred.Deferred<void>) =>
    Effect.raceFirst(Queue.take(frames), Deferred.await(ended)).pipe(
      Effect.zipRight(Deferred.isDone(ended)),
      Effect.map((done): DiarizationOutcome => (done ? "finished" : "dropped")),
    );

  const diarizeOnce = (ended: Deferred.Deferred<void>) =>
    Effect.gen(function* () {
      const openedAtMs = yield* Clock.currentTimeMillis;

      return yield* runDiarization({
        meeting,
        device,
        frames,
        current,
        ended: Deferred.await(ended),
      }).pipe(
        Effect.as<DiarizationOutcome>("finished"),
        Effect.catchTag("VoiceServiceError", (error) =>
          Effect.gen(function* () {
            const nowMs = yield* Clock.currentTimeMillis;
            const done = yield* Deferred.isDone(ended);

            if (!done && error.reason === "Idle") {
              yield* Effect.logInfo("The room diarization stream went idle, reopening on audio", {
                trackSid: track.trackSid,
              });

              return yield* resumeWithAudio(ended);
            }

            const stable = nowMs - openedAtMs >= DIARIZATION_STABLE_STREAM_MS;
            if (done || !stable || !isTransientVoiceServiceError(error)) return yield* error;

            yield* Effect.logWarning("The room diarization stream dropped, reconnecting", {
              reason: error.reason,
              trackSid: track.trackSid,
            });

            return "dropped" satisfies DiarizationOutcome;
          }),
        ),
      );
    });

  const diarize = (ended: Deferred.Deferred<void>) =>
    diarizeOnce(ended).pipe(
      Effect.retry({
        schedule: DIARIZATION_RETRY,
        while: (error) =>
          Effect.map(
            Deferred.isDone(ended),
            (done) =>
              !done && error._tag === "VoiceServiceError" && isTransientVoiceServiceError(error),
          ),
      }),
      Effect.repeat({ until: (outcome) => outcome === "finished" }),
      Effect.catchTag("VoiceServiceError", (error) =>
        Effect.logWarning("Room diarization is unavailable, the track keeps its device name", {
          reason: error.reason,
          trackSid: track.trackSid,
        }),
      ),
      Effect.catchAll((error) =>
        Effect.logWarning("Could not number the room voices, the track keeps its device name", {
          error,
          trackSid: track.trackSid,
        }),
      ),
    );

  return {
    audio: (audio) => captured(audio).pipe(Stream.tap((frame) => Queue.offer(raw, frame))),
    onResult: (draft) =>
      Effect.if(isMulti, { onTrue: () => room(draft), onFalse: () => personal(draft) }).pipe(
        Effect.catchAllCause((cause) => Effect.logError("Could not route a live result", cause)),
      ),
    during: (ended) =>
      Effect.raceFirst(
        meeting.modes.becameMulti(device.identity).pipe(Effect.as(true)),
        Deferred.await(ended).pipe(Effect.as(false)),
      ).pipe(
        Effect.flatMap((multi) => Effect.when(diarize(ended), () => multi)),
        Effect.asVoid,
      ),
    cut: Effect.zipRight(buffer.cut, cutEval),
  } satisfies TrackVoice;
});

export interface VoicedPassOptions<A, E, R> {
  readonly voice: TrackVoice;
  readonly transcribe: Effect.Effect<A, E, R>;
}

export const voicedPass = <A, E, R>({ voice, transcribe }: VoicedPassOptions<A, E, R>) =>
  Effect.gen(function* () {
    const ended = yield* Deferred.make<void>();

    const diarizing = yield* Effect.forkScoped(voice.during(ended));

    const result = yield* transcribe;

    yield* Deferred.succeed(ended, undefined);
    yield* Fiber.join(diarizing).pipe(Effect.timeout(DIARIZATION_DRAIN), Effect.ignore);
    yield* voice.cut;

    return result;
  }).pipe(Effect.scoped);
