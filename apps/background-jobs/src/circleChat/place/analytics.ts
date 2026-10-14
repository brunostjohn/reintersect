import type { AppliedMessage } from "#circleChat/place/apply";
import type {
  CircleScope,
  PlacementPass,
  PlacementPipeline,
  StructuringMessage,
} from "#circleChat/types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Cause, Effect, Option, pipe } from "effect";

export interface ConversationStartedOptions {
  readonly circle: CircleScope;
  readonly pass: PlacementPass;
  readonly pipeline: PlacementPipeline;
  readonly createdPostIds: ReadonlyArray<string>;
  readonly applied: ReadonlyArray<AppliedMessage>;
  readonly targets: ReadonlyArray<StructuringMessage>;
}

export const conversationOpeners = ({
  createdPostIds,
  applied,
  targets,
}: Pick<ConversationStartedOptions, "createdPostIds" | "applied" | "targets">) =>
  Array.filterMap(createdPostIds, (postId) => {
    const messageIds = Array.filterMap(applied, ({ messageId, toPostId, outcome }) =>
      Option.liftPredicate(messageId, () => toPostId === postId && outcome === "applied"),
    );

    return pipe(
      Array.findFirst(
        targets,
        ({ message, member }) => Option.isSome(member) && Array.contains(messageIds, message.id),
      ),
      Option.flatMap(({ member }) => member),
      Option.map((member) => ({ postId, member, messageCount: messageIds.length })),
    );
  });

export const captureConversationsStarted = Effect.fn("circleChat.analytics.conversationsStarted")(
  function* (options: ConversationStartedOptions) {
    const analytics = yield* AnalyticsService;

    yield* Effect.forEach(
      conversationOpeners(options),
      ({ postId, member, messageCount }) =>
        analytics
          .forSubject({
            circleId: options.circle.teamId,
            memberId: member.memberId,
            orgId: options.circle.organizationId,
            userId: member.userId,
          })
          .capture("circle_chat_conversation_started", {
            conversation_id: postId,
            message_count: messageCount,
            pass: options.pass,
            pipeline: options.pipeline,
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
