import { PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { claimVoiceMemosForAmbient } from "@reintersect/database/voiceMemoAmbient";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Option } from "effect";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { steerRunsForFiling } from "#circleChat/runSteer/schedule";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { REPLY_HINT_JOB_OPTIONS, replyHintKey } from "#jobDefinitions/answerReplyQuestion";

export interface WakeAmbientForPlacedMemosOptions {
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
}

export const wakeAmbientForPlacedMemos = Effect.fn("voiceMemos.wakeAmbientForPlacedMemos")(
  function* ({ teamId, messageIds }: WakeAmbientForPlacedMemosOptions) {
    const structuring = yield* StructuringScheduling;

    const nowMs = yield* Clock.currentTimeMillis;
    const claimed = yield* claimVoiceMemosForAmbient({
      teamId,
      messageIds,
      ambientAt: new Date(nowMs),
    });

    yield* structuring
      .advanceAmbient({ teamId, activity: { id: createUlid(nowMs), occurredAt: nowMs } })
      .pipe(Effect.when(() => claimed > 0));
  },
);

interface WakeFiledReadersOptions {
  readonly teamId: string;
  readonly commentId: string;
}

const wakeFiledReaders = Effect.fn("voiceMemos.wakeFiledReaders")(function* ({
  teamId,
  commentId,
}: WakeFiledReadersOptions) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment.findUnique({
    where: { id: commentId },
    select: { postId: true },
  });
  const filedPostId = Option.flatMapNullable(Option.fromNullable(comment), ({ postId }) => postId);
  const nowMs = yield* Clock.currentTimeMillis;

  yield* wakeAmbientForPlacedMemos({ teamId, messageIds: [commentId] }).pipe(
    Effect.when(() => Option.isSome(filedPostId)),
    logAndIgnoreFailure({
      label: "Couldn't wake the ambient pass for a transcribed voice memo",
      context: { teamId },
    }),
  );
  yield* Effect.transposeMapOption(filedPostId, (postId) =>
    steerRunsForFiling({
      filed: [{ toPostId: postId }],
      activity: { id: createUlid(nowMs), occurredAt: nowMs },
    }),
  ).pipe(logAndIgnoreFailure({ label: "Couldn't wake run steering for a voice memo" }));
});

export interface WakeTranscriptReadersOptions {
  readonly teamId: string;
  readonly memoId: string;
  readonly commentId: string;
  readonly sentAt: Date;
}

export const wakeTranscriptReaders = Effect.fn("voiceMemos.wakeTranscriptReaders")(function* ({
  teamId,
  memoId,
  commentId,
  sentAt,
}: WakeTranscriptReadersOptions) {
  const schedule = yield* BackgroundJobs;

  yield* Effect.annotateCurrentSpan({ "voice_memo.id": memoId });
  yield* wakeFiledReaders({ teamId, commentId }).pipe(
    logAndIgnoreFailure({
      label: "Couldn't read where a transcribed voice memo is filed",
      context: { teamId },
    }),
  );
  yield* schedule("answer-reply-question", {
    payload: { replyId: commentId },
    idempotencyKey: replyHintKey(commentId, sentAt.getTime()),
    ...REPLY_HINT_JOB_OPTIONS,
  }).pipe(logAndIgnoreFailure({ label: "Couldn't schedule a voice memo's reply hint" }));
});
