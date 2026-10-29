import type { BatchTranscriptionError } from "@reintersect/effect/services";
import { Cause, Effect, Option, Predicate } from "effect";
import { TranscribeVoiceMemoDefinition } from "#jobDefinitions/transcribeVoiceMemo";
import { implementJob } from "#lib/jobs/index";
import { refreshMemoStoryUnits } from "#stories/sweep/memo";
import { failVoiceMemo, transcribeVoiceMemo } from "#voiceMemos/transcribe";

export const TranscribeVoiceMemo = implementJob(TranscribeVoiceMemoDefinition, {
  run: Effect.fn("jobs.transcribeVoiceMemo")(function* ({ memoId }) {
    yield* Effect.annotateCurrentSpan({ "voice_memo.id": memoId });

    const failedTranscription = (error: BatchTranscriptionError) =>
      Effect.if(error.retryable, {
        onTrue: () => Effect.fail(error),
        onFalse: () => failVoiceMemo({ memoId, reason: "transcription" }),
      });

    yield* transcribeVoiceMemo(memoId).pipe(
      Effect.catchTags({
        BatchTranscriptionError: failedTranscription,
        S3Error: () => failVoiceMemo({ memoId, reason: "storage" }),
      }),
    );
    yield* refreshMemoStoryUnits(memoId);
  }),
  onFinalFailure: Effect.fn("jobs.transcribeVoiceMemo.onFinalFailure")(function* (
    { memoId },
    cause,
  ) {
    const transcription = Option.exists(Cause.failureOption(cause), (error) =>
      Predicate.isTagged(error, "BatchTranscriptionError"),
    );

    yield* failVoiceMemo({ memoId, reason: transcription ? "transcription" : "internal" });
  }),
});
