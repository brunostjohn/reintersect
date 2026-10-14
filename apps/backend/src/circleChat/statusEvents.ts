import type { ConversationStatusEvent } from "@reintersect/background-jobs";
import {
  BackgroundJobs,
  STATUS_EVENT_JOB_OPTIONS,
  statusEventKey,
} from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Effect } from "effect";

export interface DeferConversationStatusEventOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly event: ConversationStatusEvent;
  readonly atMs: number;
}

export const deferConversationStatusEvent = Effect.fn("circleChat.deferStatusEvent")(function* (
  payload: DeferConversationStatusEventOptions,
) {
  const tx = yield* TransactionService;
  const schedule = yield* BackgroundJobs;

  const card = yield* tx.run(
    builder.conversationCard
      .where("id", "=", payload.postId)
      .where("teamId", "=", payload.teamId)
      .whereExists("team", (team) => team.where("kind", "=", "chat"))
      .whereExists("post", (post) => post.where("mergedIntoPostId", "IS", null))
      .one(),
  );

  yield* schedule("apply-conversation-status-event", {
    payload,
    idempotencyKey: statusEventKey(payload),
    ...STATUS_EVENT_JOB_OPTIONS,
  }).pipe(
    defer,
    Effect.when(() => card !== undefined),
  );
});
