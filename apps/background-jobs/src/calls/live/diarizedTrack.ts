import type { DiarizationEvent, VoiceModelVersion } from "@reintersect/effect/services";
import type { ActivityTimeline, SpeakerRun } from "@reintersect/voice";
import type { LiveSegmentDraft } from "./types";
import type { MeetingVoices, ObserveVoiceOptions, TimedFrame, VoiceDevice } from "./voiceTypes";
import { createId } from "@paralleldrive/cuid2";
import { SpeakerDiarization, VOICE_SPEAKER_CHANNELS } from "@reintersect/effect/services";
import { appendActivity, dominantSpeaker, splitBySpeaker } from "@reintersect/voice";
import {
  Array,
  Duration,
  Effect,
  Fiber,
  Mailbox,
  Match,
  Option,
  pipe,
  Queue,
  Ref,
  Stream,
  SubscriptionRef,
} from "effect";
import { PCM_SAMPLES_PER_MS } from "./pcmRing";
import { EMPTY_SEND_CLOCK, recordSend, wallMsAt } from "./sendClock";
import { ACTIVITY_TIMELINE_KEEP_MS, EMBEDDING_BACKLOG } from "./voiceThresholds";

const ACTIVITY_FRAME_MS = 80;
const FINISH_WAIT = Duration.seconds(5);
const EMBEDDINGS_DRAIN = Duration.seconds(5);
const EMBEDDING_QUEUE = { capacity: EMBEDDING_BACKLOG, strategy: "sliding" } as const;

const EMPTY_TIMELINE: ActivityTimeline = {
  startMs: 0,
  frameMs: ACTIVITY_FRAME_MS,
  masks: [],
};

export interface DiarizationSession {
  readonly generation: number;
  readonly timeline: SubscriptionRef.SubscriptionRef<ActivityTimeline>;
}

export const voiceIndexOf = (generation: number, channel: number) =>
  generation * VOICE_SPEAKER_CHANNELS + channel;

const keepRecentActivity = (timeline: ActivityTimeline) => {
  const dropped = timeline.masks.length - Math.floor(ACTIVITY_TIMELINE_KEEP_MS / timeline.frameMs);

  if (dropped <= 0) return timeline;

  return {
    ...timeline,
    startMs: timeline.startMs + dropped * timeline.frameMs,
    masks: Array.drop(timeline.masks, dropped),
  };
};

export interface SplitFinalOptions {
  readonly draft: LiveSegmentDraft;
  readonly timeline: ActivityTimeline;
}

export const splitFinal = ({ draft, timeline }: SplitFinalOptions): ReadonlyArray<SpeakerRun> =>
  Array.match(draft.words ?? [], {
    onEmpty: () => [
      {
        speaker: dominantSpeaker({ timeline, startMs: draft.startMs, endMs: draft.endMs }),
        startMs: draft.startMs,
        endMs: draft.endMs,
        words: [],
        text: draft.text,
      },
    ],
    onNonEmpty: (words) => splitBySpeaker({ words, timeline }),
  });

const meanConfidence = (draft: LiveSegmentDraft, words: LiveSegmentDraft["words"]) =>
  pipe(
    Array.filterMap(words ?? [], ({ confidence }) => Option.fromNullable(confidence)),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.map((scores) => Array.reduce(scores, 0, (sum, score) => sum + score) / scores.length),
    Option.getOrElse(() => draft.confidence),
  );

export interface AttributeFinalOptions {
  readonly meeting: MeetingVoices;
  readonly device: VoiceDevice;
  readonly draft: LiveSegmentDraft;
  readonly session: Option.Option<DiarizationSession>;
}

export const attributeFinal = Effect.fn("calls.live.attributeFinal")(function* ({
  meeting,
  device,
  draft,
  session,
}: AttributeFinalOptions) {
  const timeline = yield* Option.match(session, {
    onNone: () => Effect.succeed(EMPTY_TIMELINE),
    onSome: (open) => SubscriptionRef.get(open.timeline),
  });
  const runs = Array.filter(splitFinal({ draft, timeline }), ({ text }) => text.trim().length > 0);
  const heard = yield* Effect.filter(runs, (run) =>
    Effect.map(meeting.words.echoes(run), (echo) => !echo),
  );

  return yield* Effect.forEach(heard, (run, index) =>
    Effect.gen(function* () {
      const voice = yield* Option.match(
        Option.all({ open: session, speaker: Option.fromNullable(run.speaker) }),
        {
          onNone: () => Effect.succeedNone,
          onSome: ({ open, speaker }) =>
            meeting.speakers.voiceFor({
              device,
              voiceIndex: voiceIndexOf(open.generation, speaker),
            }),
        },
      );

      return {
        ...draft,
        ...Option.match(voice, {
          onNone: () => ({}),
          onSome: ({ participantId, participantIdentity, name, memberId }) => ({
            participantId,
            participantIdentity,
            name,
            memberId,
          }),
        }),
        id: index === 0 ? draft.id : createId(),
        startMs: Math.round(run.startMs),
        endMs: Math.round(run.endMs),
        text: run.text,
        confidence: meanConfidence(draft, run.words),
        wordCount: Math.max(1, run.words.length),
        words: run.words,
      } satisfies LiveSegmentDraft;
    }),
  );
});

export const withDominantVoice = Effect.fn("calls.live.dominantVoice")(function* ({
  meeting,
  device,
  draft,
  session,
}: AttributeFinalOptions) {
  if (Option.isNone(session)) return draft;

  const timeline = yield* SubscriptionRef.get(session.value.timeline);
  const speaker = dominantSpeaker({ timeline, startMs: draft.startMs, endMs: draft.endMs });

  if (speaker === null) return draft;

  const voice = yield* meeting.speakers.known({
    device,
    voiceIndex: voiceIndexOf(session.value.generation, speaker),
  });

  return Option.match(voice, {
    onNone: () => draft,
    onSome: ({ participantIdentity, name }) => ({ ...draft, participantIdentity, name }),
  });
});

export interface RunDiarizationOptions {
  readonly meeting: MeetingVoices;
  readonly device: VoiceDevice;
  readonly frames: Queue.Queue<TimedFrame>;
  readonly current: Ref.Ref<Option.Option<DiarizationSession>>;
  readonly ended: Effect.Effect<void>;
}

export const runDiarization = Effect.fn("calls.live.diarization")(function* ({
  meeting,
  device,
  frames,
  current,
  ended,
}: RunDiarizationOptions) {
  const diarization = yield* SpeakerDiarization;

  const stream = yield* diarization.stream();
  const generation = yield* meeting.generations.next(device.participantId);
  const clock = yield* Ref.make(EMPTY_SEND_CLOCK);
  const model = yield* Ref.make(Option.none<VoiceModelVersion>());
  const timeline = yield* SubscriptionRef.make(EMPTY_TIMELINE);
  const embeddings = yield* Mailbox.make<ObserveVoiceOptions>(EMBEDDING_QUEUE);

  const onTimeline = (offsetMs: number) =>
    Effect.map(Ref.get(clock), (sent) =>
      Option.map(wallMsAt(sent, offsetMs), (wallMs) =>
        Math.max(0, wallMs - meeting.timelineOriginMs),
      ),
    );

  const handle = Match.type<DiarizationEvent>().pipe(
    Match.discriminatorsExhaustive("type")({
      ready: ({ embedder }) => Ref.set(model, Option.some(embedder)),
      activity: ({ startMs, frameMs, masks }) =>
        onTimeline(startMs).pipe(
          Effect.flatMap(
            Option.match({
              onNone: () => Effect.void,
              onSome: (atMs) =>
                SubscriptionRef.update(timeline, (known) =>
                  keepRecentActivity(appendActivity(known, { startMs: atMs, frameMs, masks })),
                ),
            }),
          ),
        ),
      embedding: ({ speaker, embedding, cleanSpeechMs, atMs }) =>
        Effect.all([Ref.get(model), onTimeline(atMs)]).pipe(
          Effect.flatMap(([version, heardAt]) =>
            Option.match(version, {
              onNone: () => Effect.void,
              onSome: (known) =>
                embeddings
                  .offer({
                    device,
                    voiceIndex: voiceIndexOf(generation, speaker),
                    embedding,
                    cleanSpeechMs,
                    atMs: Option.getOrElse(heardAt, () => 0),
                    model: known,
                  })
                  .pipe(Effect.asVoid),
            }),
          ),
        ),
    }),
  );

  yield* Queue.takeAll(frames);
  yield* Ref.set(current, Option.some({ generation, timeline }));
  yield* Effect.addFinalizer(() => Ref.set(current, Option.none()));
  yield* Stream.fromQueue(frames).pipe(
    Stream.runForEach((frame) =>
      Ref.update(clock, (sent) =>
        recordSend({
          clock: sent,
          durationMs: frame.pcm.length / PCM_SAMPLES_PER_MS,
          wallMs: frame.wallMs,
        }),
      ).pipe(
        Effect.zipRight(
          stream.send(new Uint8Array(frame.pcm.buffer, frame.pcm.byteOffset, frame.pcm.byteLength)),
        ),
      ),
    ),
    Effect.catchTag("VoiceServiceError", () => Effect.void),
    Effect.forkScoped,
  );

  const identifier = yield* Mailbox.toStream(embeddings).pipe(
    Stream.runForEach(meeting.speakers.observe),
    Effect.forkScoped,
  );

  yield* Effect.addFinalizer(() =>
    embeddings.end.pipe(
      Effect.zipRight(Fiber.join(identifier)),
      Effect.timeout(EMBEDDINGS_DRAIN),
      Effect.ignore,
    ),
  );

  const events = yield* stream.events.pipe(Stream.runForEach(handle), Effect.forkScoped);

  yield* Effect.raceFirst(
    Fiber.join(events),
    ended.pipe(
      Effect.zipRight(stream.finish.pipe(Effect.catchTag("VoiceServiceError", () => Effect.void))),
      Effect.zipRight(Fiber.join(events).pipe(Effect.timeout(FINISH_WAIT), Effect.ignore)),
    ),
  );
}, Effect.scoped);
