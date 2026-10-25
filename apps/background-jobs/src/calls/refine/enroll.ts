import type { VoiceModelVersion } from "@reintersect/effect/services";
import type { IdentifiedVoice } from "./identify.ts";
import type { TrackAudio } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { SpeakerEmbedding, Voiceprints } from "@reintersect/effect/services";
import { addsDiversity, MIN_CLEAN_SPEECH_MS, needsLabel, speechPurity } from "@reintersect/voice";
import { Array, Effect, Option, pipe } from "effect";
import { REFINE_SPEAKER_CLIPS_MAX } from "./constants.ts";
import { slicePcm, toCallMs } from "./timeline.ts";

interface ClipSpan {
  readonly startMs: number;
  readonly endMs: number;
}

interface StoreClipOptions {
  readonly organizationId: string;
  readonly audio: TrackAudio;
  readonly clip: ClipSpan;
}

const storeClip = Effect.fn("calls.refine.storeClip")(function* ({
  organizationId,
  audio,
  clip,
}: StoreClipOptions) {
  const voiceprints = yield* Voiceprints;

  const pcm = slicePcm({ pcm: audio.pcm, startMs: clip.startMs, endMs: clip.endMs });
  const clipKey = yield* voiceprints.putClip({ organizationId, pcm });

  return {
    pcm,
    clipKey,
    startMs: Math.round(toCallMs({ spans: audio.spans, wavMs: clip.startMs })),
    endMs: Math.round(toCallMs({ spans: audio.spans, wavMs: clip.endMs })),
  };
});

export interface EnrollRefinedVoiceOptions {
  readonly callId: string;
  readonly organizationId: string;
  readonly identified: IdentifiedVoice;
  readonly audio: TrackAudio;
  readonly model: VoiceModelVersion;
}

const enrollConfirmedVoice = Effect.fn("calls.refine.enrollConfirmedVoice")(function* ({
  callId,
  organizationId,
  identified: { voice, resolution, pool },
  audio,
  model,
}: EnrollRefinedVoiceOptions) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;

  const enrollment = Option.all({
    personId: Option.fromNullable(resolution.personId),
    embedding: Option.fromNullable(voice.speaker.embedding),
    clip: Array.head(voice.speaker.clips),
  }).pipe(
    Option.filter(
      (found) =>
        voice.speaker.cleanSpeechMs >= MIN_CLEAN_SPEECH_MS &&
        addsDiversity({
          sample: found.embedding,
          existing: pipe(
            Array.findFirst(pool.candidates, (candidate) => candidate.personId === found.personId),
            Option.match({ onNone: () => [], onSome: ({ samples }) => samples }),
          ),
        }),
    ),
  );

  if (Option.isNone(enrollment)) return 0;

  const { personId, embedding, clip } = enrollment.value;
  const already = yield* db.voiceprint.count({
    where: { callId, personId, channel: "room", source: "meeting" },
  });

  if (already > 0) return 0;

  const stored = yield* storeClip({ organizationId, audio, clip });

  yield* voiceprints.enroll({
    organizationId,
    personId,
    embedding,
    speechMs: Math.round(voice.speaker.cleanSpeechMs),
    channel: "room",
    source: "meeting",
    callId,
    clipKey: stored.clipKey,
    clipStartMs: stored.startMs,
    clipEndMs: stored.endMs,
    quality: speechPurity(voice.speaker),
    ...model,
  });

  return 1;
});

const keepLabelClips = Effect.fn("calls.refine.keepLabelClips")(function* ({
  organizationId,
  identified: { voice },
  audio,
  model,
}: EnrollRefinedVoiceOptions) {
  const db = yield* PrismaService;
  const voiceprints = yield* Voiceprints;
  const embedder = yield* SpeakerEmbedding;

  const already = yield* db.voiceSpeakerClip.count({
    where: { callParticipantId: voice.participantId },
  });

  if (already > 0) return 0;

  const clips = Array.take(voice.speaker.clips, REFINE_SPEAKER_CLIPS_MAX);

  yield* Effect.forEach(
    clips,
    (clip) =>
      Effect.gen(function* () {
        const stored = yield* storeClip({ organizationId, audio, clip });
        const embedded = yield* embedder.embed(stored.pcm).pipe(
          Effect.map(Option.some),
          Effect.catchTag("VoiceServiceError", () => Effect.succeedNone),
        );

        yield* voiceprints.insertSpeakerClip({
          organizationId,
          owner: { callParticipantId: voice.participantId },
          clipKey: stored.clipKey,
          startMs: stored.startMs,
          endMs: stored.endMs,
          speechMs: Math.round(clip.endMs - clip.startMs),
          embedding: Option.match(embedded, {
            onNone: () => null,
            onSome: (result) => result.embedding,
          }),
          ...Option.match(embedded, {
            onNone: () => model,
            onSome: ({ model: embedModel, modelVersion }) => ({
              model: embedModel,
              modelVersion,
            }),
          }),
        });
      }),
    { discard: true },
  );

  return clips.length;
});

export const enrollRefinedVoice = Effect.fn("calls.refine.enrollRefinedVoice")(
  function* (options: EnrollRefinedVoiceOptions) {
    const { identified } = options;

    if (identified.voice.held) return;

    const enrolled =
      identified.resolution.resolution === "confirmed" ? yield* enrollConfirmedVoice(options) : 0;
    const clips = needsLabel(identified.resolution.resolution) ? yield* keepLabelClips(options) : 0;

    yield* Effect.annotateCurrentSpan({
      "call.participant_id": identified.voice.participantId,
      "call.refine.voiceprints": enrolled,
      "call.refine.label_clips": clips,
    });
  },
  (effect, { callId, identified }) =>
    effect.pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Couldn't store a refined voice's voiceprint or label clips", {
          callId,
          participantId: identified.voice.participantId,
          errorTag: error._tag,
        }),
      ),
    ),
);
