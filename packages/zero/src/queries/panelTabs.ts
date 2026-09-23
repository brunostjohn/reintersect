import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleAgentConversationById } from "#helpers/index";

export const panelTabQueries = {
  forConversation: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }),
    ({ args: { conversationId }, ctx }) =>
      builder.memberAgentConversationPanelTab
        .where("memberId", "=", ctx.memberId)
        .where("conversationId", "=", conversationId)
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
          scalar: true,
        })
        .orderBy("position", "asc")
        .orderBy("id", "asc"),
  ),
};
