import type { VoiceModelVersion } from "@reintersect/effect/services";
import type { Embedding, VoiceCandidate } from "@reintersect/voice";
import type { MemoClip, PlannedSpeaker, ResolvedSpeaker } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Voiceprints } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import {
  addsDiversity,
  isNamedResolution,
  needsLabel,
  speechPurity,
  VOICE_THRESHOLDS,
} from "@reintersect/voice";
import { Array, Effect, Option, pipe } from "effect";
import { SPEAKER_CLIPS_MAX } from "./constants.ts";

const memoClipKey = (fileUploadId: string, { startMs, endMs }: MemoClip) =>
  `memo:${fileUploadId}#${Math.round(startMs)}-${Math.round(endMs)}`;

const ENROLL_AFTER_SCORE = VOICE_THRESHOLDS.memo.accept + VOICE_THRESHOLDS.memo.margin;

interface EnrollmentChoiceOptions {
  readonly speaker: ResolvedSpeaker;
  readonly embedding: Embedding;
  readonly senderPersonId: string;
  readonly candidates: ReadonlyArray<VoiceCandidate>;
}

const shouldEnroll = ({
  speaker,
  embedding,
  senderPersonId,
  candidates,
}: EnrollmentChoiceOptions) => {
  if (speaker.personId === null) return false;

  if (speaker.personId === senderPersonId) return isNamedResolution(speaker.resolution);

  const existing = pipe(
    Array.findFirst(candidates, ({ personId }) => personId === speaker.personId),
    Option.match({ onNone: () => [], onSome: ({ samples }) => samples }),
  );

  return (
    speaker.resolution === "auto" &&
    (speaker.confidence ?? 0) >= ENROLL_AFTER_SCORE &&
    addsDiversity({ sample: embedding, existing })
  );
};

const wholeSpan = (speaker: PlannedSpeaker, durationMs: number): MemoClip => ({
  startMs: 0,
  endMs: Math.max(durationMs, speaker.speechMs),
});

export interface EnrollMemoVoicesOptions {
  readonly memoId: string;
  readonly organizationId: string;
  readonly fileUploadId: string;
  readonly durationMs: number;
  readonly model: Option.Option<VoiceModelVersion>;
  readonly speakers: ReadonlyArray<PlannedSpeaker>;
  readonly resolved: ReadonlyArray<ResolvedSpeaker>;
  readonly speakerIds: ReadonlyMap<number, string>;
  readonly senderPersonId: string;
  readonly candidates: ReadonlyArray<VoiceCandidate>;
}

export const enrollMemoVoices = Effect.fn("voiceMemos.enrollVoices")(
  function* (options: EnrollMemoVoicesOptions) {
    const db = yield* PrismaService;
    const voiceprints = yield* Voiceprints;

    if (Option.isNone(options.model)) return;

    const version = options.model.value;
    const alreadyEnrolled = yield* db.voiceprint.count({ where: { voiceMemoId: options.memoId } });
    const voices = Array.filterMap(options.speakers, (speaker) =>
      Option.all({
        speaker: Option.some(speaker),
        voice: speaker.voice,
        resolved: Array.findFirst(options.resolved, ({ index }) => index === speaker.index),
      }),
    );
    const enrollments = Array.filterMap(voices, ({ speaker, voice, resolved }) =>
      pipe(
        Option.fromNullable(voice.embedding),
        Option.filter((embedding) =>
          shouldEnroll({
            speaker: resolved,
            embedding,
            senderPersonId: options.senderPersonId,
            candidates: options.candidates,
          }),
        ),
        Option.flatMap((embedding) =>
          Option.map(Option.fromNullable(resolved.personId), (personId) => ({
            personId,
            embedding,
            voice,
            clip: Option.getOrElse(Array.head(voice.clips), () =>
              wholeSpan(speaker, options.durationMs),
            ),
          })),
        ),
      ),
    );

    const toEnroll = alreadyEnrolled > 0 ? [] : enrollments;

    yield* Effect.forEach(
      toEnroll,
      ({ personId, embedding, voice, clip }) =>
        voiceprints.enroll({
          organizationId: options.organizationId,
          personId,
          embedding,
          speechMs: Math.round(voice.cleanSpeechMs),
          channel: "memo",
          source: "memo",
          voiceMemoId: options.memoId,
          clipKey: memoClipKey(options.fileUploadId, clip),
          clipStartMs: Math.round(clip.startMs),
          clipEndMs: Math.round(clip.endMs),
          quality: speechPurity(voice),
          ...version,
        }),
      { discard: true },
    );

    const clips = Array.flatMap(voices, ({ speaker, voice, resolved }) =>
      pipe(
        Option.fromNullable(options.speakerIds.get(speaker.index)),
        Option.filter(() => needsLabel(resolved.resolution)),
        Option.match({
          onNone: () => [],
          onSome: (memoSpeakerId) =>
            Array.map(Array.take(voice.clips, SPEAKER_CLIPS_MAX), (clip, position) => ({
              memoSpeakerId,
              clip,
              embedding: position === 0 ? voice.embedding : null,
              speechMs: Math.round(clip.endMs - clip.startMs),
            })),
        }),
      ),
    );

    yield* Effect.forEach(
      clips,
      ({ memoSpeakerId, clip, embedding, speechMs }) =>
        voiceprints.insertSpeakerClip({
          organizationId: options.organizationId,
          owner: { memoSpeakerId },
          clipKey: memoClipKey(options.fileUploadId, clip),
          startMs: Math.round(clip.startMs),
          endMs: Math.round(clip.endMs),
          speechMs,
          embedding,
          ...version,
        }),
      { discard: true },
    );

    yield* Effect.annotateCurrentSpan({
      "voice_memo.enrolled": toEnroll.length,
      "voice_memo.label_clips": clips.length,
    });
  },
  logAndIgnoreFailure({ label: "Couldn't store a voice memo's voiceprints or label clips" }),
);
