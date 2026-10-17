import type { AppBuilderToolPartType } from "@reintersect/database/agentTranscript";
import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { accessibleAgentTranscriptById } from "#helpers/index";

export const APP_PREVIEW_ITEM_TYPE = "tool-ShowAppPreview" satisfies AppBuilderToolPartType;

export const agentAppPreviewQueries = {
  forConversation: defineQuery(
    Schema.Struct({ conversationId: Schema.String }),
    ({ args: { conversationId }, ctx }) =>
      builder.memberAgentConversationAssistantItem
        .where("conversationId", "=", conversationId)
        .where("type", "=", APP_PREVIEW_ITEM_TYPE)
        .where("hidden", "=", false)
        .whereExists("conversation", accessibleAgentTranscriptById(ctx, conversationId), {
          scalar: true,
        })
        .related("segment")
        .orderBy("id", "asc"),
  ),
};

export type AgentAppPreviewsResult = QueryResultType<typeof agentAppPreviewQueries.forConversation>;
