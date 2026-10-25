import type { VoiceMemoFailureReason } from "@reintersect/effect/services";
import type { VoiceMemoSummary } from "@reintersect/voice";
import type { MemoSummaryCredits, ResolvedSpeaker, TranscriptPlan } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Effect, Option, pipe } from "effect";

const STARTABLE_STATUSES = ["pending", "transcribing"] as const;

export const beginTranscription = Effect.fn("voiceMemos.beginTranscription")(function* (
  memoId: string,
) {
  const db = yield* PrismaService;

  const updated = yield* db.voiceMemo.updateMany({
    where: { id: memoId, status: { in: [...STARTABLE_STATUSES] } },
    data: { status: "transcribing", failure: null },
  });

  return updated.count > 0;
});

export const enrolmentWritten = Effect.fn("voiceMemos.enrolmentWritten")(function* (
  memoId: string,
) {
  const db = yield* PrismaService;

  const [voiceprints, clips] = yield* Effect.all(
    [
      db.voiceprint.count({ where: { voiceMemoId: memoId } }),
      db.voiceSpeakerClip.count({ where: { memoSpeaker: { memoId } } }),
    ],
    { concurrency: 2 },
  );

  return voiceprints + clips > 0;
});

export interface WriteTranscriptOptions {
  readonly memoId: string;
  readonly plan: TranscriptPlan;
  readonly resolved: ReadonlyArray<ResolvedSpeaker>;
  readonly language: string | null;
}

export const writeTranscript = Effect.fn("voiceMemos.writeTranscript")(function* ({
  memoId,
  plan,
  resolved,
  language,
}: WriteTranscriptOptions) {
  const db = yield* PrismaService;

  const speakers = Array.map(plan.speakers, (speaker) => {
    const resolution = Array.findFirst(resolved, ({ index }) => index === speaker.index);

    return {
      id: createId(),
      memoId,
      index: speaker.index,
      speechMs: Math.round(speaker.speechMs),
      personId: pipe(
        resolution,
        Option.flatMap(({ personId }) => Option.fromNullable(personId)),
        Option.getOrNull,
      ),
      resolution: Option.match(resolution, {
        onNone: () => "unknown" as const,
        onSome: (found) => found.resolution,
      }),
      confidence: pipe(
        resolution,
        Option.flatMap(({ confidence }) => Option.fromNullable(confidence)),
        Option.getOrNull,
      ),
    };
  });
  const speakerIds = new Map(Array.map(speakers, ({ index, id }) => [index, id] as const));
  const segments = Array.filterMap(plan.segments, (segment) =>
    Option.map(Option.fromNullable(speakerIds.get(segment.speakerIndex)), (speakerId) => ({
      id: createId(),
      memoId,
      seq: segment.seq,
      speakerId,
      startMs: Math.round(segment.startMs),
      endMs: Math.round(segment.endMs),
      text: segment.text,
      confidence: segment.confidence,
      wordCount: segment.wordCount,
    })),
  );

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.voiceMemoSpeaker.deleteMany({ where: { memoId } });
      yield* db.voiceMemoSpeaker
        .createMany({ data: speakers })
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(speakers)));
      yield* db.voiceMemoSegment
        .createMany({ data: segments })
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(segments)));
      yield* db.voiceMemo.update({ where: { id: memoId }, data: { language } });
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "voice_memo.speakers": speakers.length,
    "voice_memo.segments": segments.length,
  });

  return speakerIds;
});

export interface MarkReadyOptions {
  readonly memoId: string;
  readonly summary: Option.Option<VoiceMemoSummary>;
  readonly summaryModel: Option.Option<string>;
  readonly summaryPromptVersion: Option.Option<string>;
  readonly credits: MemoSummaryCredits;
}

export const markReady = Effect.fn("voiceMemos.markReady")(function* ({
  memoId,
  summary,
  summaryModel,
  summaryPromptVersion,
  credits,
}: MarkReadyOptions) {
  const db = yield* PrismaService;
  const nowMs = yield* Clock.currentTimeMillis;

  const transcribedAt = new Date(nowMs);
  const updated = yield* db.voiceMemo.updateMany({
    where: { id: memoId, status: "transcribing" },
    data: {
      status: "ready",
      failure: null,
      transcribedAt,
      transcriptRevision: { increment: 1 },
      summary: Option.match(summary, {
        onNone: () => Prisma.DbNull,
        onSome: (value) => ({ ...value, credits }),
      }),
      summaryModel: Option.getOrNull(summaryModel),
      summaryPromptVersion: Option.getOrNull(summaryPromptVersion),
    },
  });

  return Option.liftPredicate(transcribedAt, () => updated.count > 0);
});

export interface MarkFailedOptions {
  readonly memoId: string;
  readonly reason: VoiceMemoFailureReason;
}

export const markFailed = Effect.fn("voiceMemos.markFailed")(function* ({
  memoId,
  reason,
}: MarkFailedOptions) {
  const db = yield* PrismaService;

  const updated = yield* db.voiceMemo.updateMany({
    where: { id: memoId, status: { in: ["pending", "transcribing"] } },
    data: { status: "failed", failure: reason },
  });

  return updated.count > 0;
});
