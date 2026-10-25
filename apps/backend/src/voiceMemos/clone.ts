import { createId } from "@paralleldrive/cuid2";
import {
  BackgroundJobs,
  TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS,
  transcribeVoiceMemoKey,
} from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Clock, Effect, HashMap, Option } from "effect";

const SETTLED_STATUSES: ReadonlyArray<string> = ["ready", "failed"];

export interface CloneMovedVoiceMemosOptions {
  readonly organizationId: string;
  readonly teamId: string;
  readonly commentIds: ReadonlyArray<string>;
}

export const cloneMovedVoiceMemos = Effect.fn("voiceMemos.cloneMoved")(function* ({
  organizationId,
  teamId,
  commentIds,
}: CloneMovedVoiceMemosOptions) {
  const tx = yield* TransactionService;
  const schedule = yield* BackgroundJobs;

  if (!Array.isNonEmptyReadonlyArray(commentIds)) return 0;

  const copies = yield* tx.run(
    builder.fileUpload
      .where("uploadLocation", "=", "Comment")
      .where("locationId", "IN", [...commentIds])
      .where("copiedFromId", "IS NOT", null),
  );
  const copyOf = HashMap.fromIterable(
    Array.filterMap(copies, ({ id, copiedFromId, locationId }) =>
      Option.all([Option.fromNullable(copiedFromId), Option.fromNullable(locationId)]).pipe(
        Option.map(([sourceId, commentId]) => [sourceId, { id, commentId }] as const),
      ),
    ),
  );
  const sourceIds = Array.fromIterable(HashMap.keys(copyOf));

  if (!Array.isNonEmptyReadonlyArray(sourceIds)) return 0;

  const now = yield* Clock.currentTimeMillis;
  const sources = yield* tx.run(
    builder.voiceMemo
      .where("organizationId", "=", organizationId)
      .where("fileUploadId", "IN", sourceIds)
      .where("memberChatMessageId", "IS NOT", null)
      .related("speakers")
      .related("segments"),
  );
  const clones = Array.filterMap(sources, (source) =>
    Option.map(HashMap.get(copyOf, source.fileUploadId), (copy) => ({
      source,
      copy,
      id: createId(),
    })),
  );

  yield* Effect.forEach(
    clones,
    Effect.fn(function* ({ source, copy, id }) {
      const speakerIds = HashMap.fromIterable(
        Array.map(source.speakers, ({ id: speakerId }) => [speakerId, createId()] as const),
      );

      yield* tx.mutate.voiceMemo.insert({
        id,
        organizationId: source.organizationId,
        fileUploadId: copy.id,
        teamId,
        commentId: copy.commentId,
        memberChatMessageId: null,
        senderMemberId: source.senderMemberId,
        durationMs: source.durationMs,
        status: source.status === "transcribing" ? "pending" : source.status,
        failure: source.failure,
        attempt: source.attempt,
        transcriptRevision: source.transcriptRevision,
        speakerRevision: source.speakerRevision,
        language: source.language,
        summary: source.summary,
        summaryModel: source.summaryModel,
        summaryPromptVersion: source.summaryPromptVersion,
        transcribedAt: source.transcribedAt,
        createdAt: source.createdAt,
        updatedAt: now,
      });
      yield* Effect.forEach(
        source.speakers,
        (speaker) =>
          Effect.transposeMapOption(HashMap.get(speakerIds, speaker.id), (speakerId) =>
            tx.mutate.voiceMemoSpeaker.insert({
              id: speakerId,
              memoId: id,
              index: speaker.index,
              personId: speaker.personId,
              resolution: speaker.resolution,
              confidence: speaker.confidence,
              speechMs: speaker.speechMs,
              labeledById: speaker.labeledById,
              labeledAt: speaker.labeledAt,
              createdAt: speaker.createdAt,
            }),
          ),
        { discard: true },
      );
      yield* Effect.forEach(
        source.segments,
        (segment) =>
          Effect.transposeMapOption(HashMap.get(speakerIds, segment.speakerId), (speakerId) =>
            tx.mutate.voiceMemoSegment.insert({
              id: createId(),
              memoId: id,
              seq: segment.seq,
              speakerId,
              startMs: segment.startMs,
              endMs: segment.endMs,
              text: segment.text,
              confidence: segment.confidence,
              wordCount: segment.wordCount,
            }),
          ),
        { discard: true },
      );
      yield* schedule("transcribe-voice-memo", {
        payload: { memoId: id },
        idempotencyKey: transcribeVoiceMemoKey(id, source.attempt),
        ...TRANSCRIBE_VOICE_MEMO_JOB_OPTIONS,
      }).pipe(
        defer,
        Effect.when(() => !Array.contains(SETTLED_STATUSES, source.status)),
      );
    }),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({ "voice_memo.cloned": clones.length });

  return clones.length;
});
