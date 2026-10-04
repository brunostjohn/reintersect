import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleAgentConversationById } from "#helpers/index";

export const reviewCommentQueries = {
  forConversation: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }),
    ({ args: { conversationId }, ctx }) =>
      builder.memberAgentConversationReviewComment
        .where("memberId", "=", ctx.memberId)
        .where("conversationId", "=", conversationId)
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
          scalar: true,
        })
        .orderBy("createdAt", "asc")
        .orderBy("id", "asc"),
  ),
};
