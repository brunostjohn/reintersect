import type { SessionCtx } from "@reintersect/zero/helpers";
import type { CircleScope } from "#circleChat/types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Cause, Effect } from "effect";

export interface ConversationsStartedOptions {
  readonly circle: CircleScope;
  readonly ctx: SessionCtx;
  readonly postIds: ReadonlyArray<string>;
  readonly pass: "agent_mention" | "call_topics" | "voice_memo_topics";
  readonly messageCount: number;
}

export const captureConversationsStartedBy = Effect.fn("circleChat.analytics.startedBy")(
  function* ({ circle, ctx, postIds, pass, messageCount }: ConversationsStartedOptions) {
    const analytics = yield* AnalyticsService;

    const session = analytics.forSubject({
      circleId: circle.teamId,
      memberId: ctx.memberId,
      orgId: circle.organizationId,
      userId: ctx.userId,
    });

    yield* Effect.forEach(
      postIds,
      (postId) =>
        session.capture("circle_chat_conversation_started", {
          conversation_id: postId,
          message_count: messageCount,
          pass,
          $insert_id: `circle_chat_conversation_started:${postId}`,
        }),
      { discard: true },
    );
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record circle chat conversation starts", {
      cause: Cause.pretty(cause),
    }),
  ),
);
