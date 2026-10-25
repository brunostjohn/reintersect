import type { LoadedVoiceMemo } from "./load.ts";
import { createUlid } from "@reintersect/database/ulid";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Option } from "effect";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { scheduleDmExtras } from "#dmExtras/schedule";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { SearchSyncScheduler } from "#services/searchSync";
import { wakeTranscriptReaders } from "./proactive.ts";
import {
  VOICE_MEMO_TOPICS_DELAY_MS,
  VOICE_MEMO_TOPICS_JOB_OPTIONS,
  voiceMemoTopicsKey,
} from "./schema.ts";

interface CircleFanOutOptions {
  readonly memo: LoadedVoiceMemo;
  readonly teamId: string;
  readonly commentId: string;
  readonly comment: NonNullable<LoadedVoiceMemo["comment"]>;
  readonly transcriptRevision: number;
  readonly transcribedAt: Option.Option<Date>;
}

const fanOutCircleMemo = Effect.fn("voiceMemos.fanOut.circle")(function* ({
  memo,
  teamId,
  commentId,
  comment,
  transcriptRevision,
  transcribedAt,
}: CircleFanOutOptions) {
  const structuring = yield* StructuringScheduling;
  const schedule = yield* BackgroundJobs;
  const nowMs = yield* Clock.currentTimeMillis;

  const activity = { id: createUlid(nowMs), occurredAt: nowMs };
  const windows = { teamId, activity, restartKey: Option.none<string>() };
  const held = comment.filing === "pending";
  const filedPostId = Option.fromNullable(comment.postId);
  const topics = { teamId, memoId: memo.id, transcriptRevision };

  yield* Effect.all(
    [
      structuring.advancePlace(windows),
      structuring.advanceBatch(windows),
      structuring.advanceSmalltalk(windows),
    ],
    { discard: true },
  ).pipe(
    Effect.when(() => held),
    logAndIgnoreFailure({
      label: "Couldn't release a voice memo for placement",
      context: { teamId },
    }),
  );
  yield* structuring
    .recheck({
      payload: {
        teamId,
        placeRequestKey: `voice-memo-${memo.id}-${transcriptRevision}`,
        messageIds: [commentId],
        wait: 0,
      },
      delayMs: 0,
    })
    .pipe(
      Effect.when(() => comment.filing === "machine"),
      logAndIgnoreFailure({
        label: "Couldn't recheck a transcribed voice memo",
        context: { teamId },
      }),
    );
  yield* Effect.transposeMapOption(filedPostId, (postId) =>
    Effect.all(
      [
        structuring.advanceCards({ ...windows, postIds: [postId] }),
        structuring.extractConversations([postId]),
        structuring.advancePromises({ teamId, activity }),
      ],
      { discard: true },
    ),
  ).pipe(
    logAndIgnoreFailure({
      label: "Couldn't refresh a voice memo's conversation",
      context: { teamId },
    }),
  );
  yield* Effect.transposeMapOption(
    Option.filter(
      Option.fromNullable(comment.streamEntry?.id),
      () => Option.isNone(filedPostId) && !held,
    ),
    (entryId) => structuring.rewindSmalltalk({ ...windows, entryId }),
  ).pipe(logAndIgnoreFailure({ label: "Couldn't rewind small talk for a voice memo" }));
  yield* structuring
    .syncMessages([commentId])
    .pipe(logAndIgnoreFailure({ label: "Couldn't sync a voice memo message to search" }));
  yield* schedule("structure-voice-memo-topics", {
    payload: topics,
    idempotencyKey: voiceMemoTopicsKey(topics),
    delay: VOICE_MEMO_TOPICS_DELAY_MS,
    ...VOICE_MEMO_TOPICS_JOB_OPTIONS,
  }).pipe(
    Effect.when(() => Option.isSome(transcribedAt)),
    logAndIgnoreFailure({ label: "Couldn't schedule a voice memo's topics" }),
  );
  yield* wakeTranscriptReaders({
    teamId,
    memoId: memo.id,
    commentId,
    sentAt: comment.createdAt,
  }).pipe(Effect.when(() => Option.isSome(transcribedAt)));
});

interface DirectMessageFanOutOptions {
  readonly messageId: string;
  readonly pair: NonNullable<LoadedVoiceMemo["memberChatMessage"]>;
}

const fanOutDirectMessageMemo = Effect.fn("voiceMemos.fanOut.directMessage")(function* ({
  messageId,
  pair,
}: DirectMessageFanOutOptions) {
  const schedule = yield* BackgroundJobs;
  const nowMs = yield* Clock.currentTimeMillis;

  yield* scheduleDmExtras({
    fromMemberId: pair.fromMemberId,
    toMemberId: pair.toMemberId,
    activity: { id: createUlid(nowMs), occurredAt: nowMs },
  }).pipe(logAndIgnoreFailure({ label: "Couldn't advance a DM window for a voice memo" }));
  yield* schedule("sync-direct-message-to-meilisearch", {
    payload: { messageId },
    ...SEARCH_SYNC_JOB_OPTIONS,
    deduplication: searchSyncDeduplication(`direct-message:${messageId}`),
  }).pipe(logAndIgnoreFailure({ label: "Couldn't sync a voice memo DM to search" }));
});

export interface FanOutVoiceMemoOptions {
  readonly memo: LoadedVoiceMemo;
  readonly transcriptRevision: number;
  readonly transcribedAt: Option.Option<Date>;
}

export const fanOutVoiceMemo = Effect.fn("voiceMemos.fanOut")(function* ({
  memo,
  transcriptRevision,
  transcribedAt,
}: FanOutVoiceMemoOptions) {
  const searchSync = yield* Effect.serviceOption(SearchSyncScheduler);

  const circle = Option.all({
    teamId: Option.fromNullable(memo.teamId),
    commentId: Option.fromNullable(memo.commentId),
    comment: Option.fromNullable(memo.comment),
  });
  const direct = Option.all({
    messageId: Option.fromNullable(memo.memberChatMessageId),
    pair: Option.fromNullable(memo.memberChatMessage),
  });

  yield* Effect.transposeMapOption(circle, (scope) =>
    fanOutCircleMemo({ memo, transcriptRevision, transcribedAt, ...scope }),
  );
  yield* Effect.transposeMapOption(direct, fanOutDirectMessageMemo);
  yield* Effect.transposeMapOption(searchSync, (scheduler) =>
    scheduler
      .scheduleAssetSync(memo.fileUploadId)
      .pipe(logAndIgnoreFailure({ label: "Couldn't sync a voice memo asset to search" })),
  );
});
