import type { LoadedVoiceMemo } from "./load.ts";
import { createUlid } from "@reintersect/database/ulid";
import { Clock, Effect, Option } from "effect";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { scheduleDmExtras } from "#dmExtras/schedule";
import { SEARCH_SYNC_JOB_OPTIONS, searchSyncDeduplication } from "#exports/searchSync";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { SearchSyncScheduler } from "#services/searchSync";
import { followMemoExternals } from "./followExternals.ts";

interface CircleReattributionOptions {
  readonly teamId: string;
  readonly commentId: string;
  readonly comment: NonNullable<LoadedVoiceMemo["comment"]>;
}

const reattributeCircleMemo = Effect.fn("voiceMemos.reattribute.circle")(function* ({
  teamId,
  commentId,
  comment,
}: CircleReattributionOptions) {
  const structuring = yield* StructuringScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const activity = { id: createUlid(nowMs), occurredAt: nowMs };

  yield* Effect.transposeMapOption(Option.fromNullable(comment.postId), (postId) =>
    Effect.all(
      [
        structuring.extractConversations([postId]),
        structuring.advancePromises({ teamId, activity }),
      ],
      { discard: true },
    ),
  );
  yield* structuring.syncMessages([commentId]);
});

interface DirectMessageReattributionOptions {
  readonly messageId: string;
  readonly pair: NonNullable<LoadedVoiceMemo["memberChatMessage"]>;
}

const reattributeDirectMessageMemo = Effect.fn("voiceMemos.reattribute.directMessage")(function* ({
  messageId,
  pair,
}: DirectMessageReattributionOptions) {
  const schedule = yield* BackgroundJobs;
  const nowMs = yield* Clock.currentTimeMillis;

  yield* scheduleDmExtras({
    fromMemberId: pair.fromMemberId,
    toMemberId: pair.toMemberId,
    activity: { id: createUlid(nowMs), occurredAt: nowMs },
  });
  yield* schedule("sync-direct-message-to-meilisearch", {
    payload: { messageId },
    ...SEARCH_SYNC_JOB_OPTIONS,
    deduplication: searchSyncDeduplication(`direct-message:${messageId}`),
  });
});

export const memoFollowUps = Effect.fn("voiceMemos.followUps")(function* (memo: LoadedVoiceMemo) {
  const searchSync = yield* SearchSyncScheduler;

  yield* followMemoExternals(memo.id);
  yield* Effect.transposeMapOption(
    Option.all({
      teamId: Option.fromNullable(memo.teamId),
      commentId: Option.fromNullable(memo.commentId),
      comment: Option.fromNullable(memo.comment),
    }),
    reattributeCircleMemo,
  );
  yield* Effect.transposeMapOption(
    Option.all({
      messageId: Option.fromNullable(memo.memberChatMessageId),
      pair: Option.fromNullable(memo.memberChatMessage),
    }),
    reattributeDirectMessageMemo,
  );
  yield* searchSync.scheduleAssetSync(memo.fileUploadId);
});
