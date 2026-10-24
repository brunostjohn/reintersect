import { Duration, Schema } from "effect";

export const FIND_CONVERSATION_OVERLAP_JOB = "find-conversation-overlap";

export const OVERLAP_FIND_DELAY = Duration.minutes(2);

export const OVERLAP_FIND_DEDUPE_WINDOW = Duration.minutes(30);

export const OVERLAP_FIND_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const FindConversationOverlapPayload = Schema.Struct({
  teamId: Schema.String,
  postId: Schema.String,
});

export type OverlapFind = typeof FindConversationOverlapPayload.Type;

export const overlapFindBucket = (nowMs: number) =>
  Math.floor(nowMs / Duration.toMillis(OVERLAP_FIND_DEDUPE_WINDOW));

export const overlapFindKey = (postId: string, nowMs: number) =>
  `${postId}-${overlapFindBucket(nowMs)}`;

export const overlapRequestKey = (postId: string, nowMs: number) =>
  `overlap-${overlapFindKey(postId, nowMs)}`;
