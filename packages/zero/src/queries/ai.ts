import type { LiveSchema, Query } from "@reintersect/database/zero";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  accessibleAgentConversation,
  accessibleAgentConversationById,
  paginateOptional,
  WithPagination,
} from "#helpers/index";

const AgentConversationFilterSchema = Schema.Literal("running", "failed");

export type AgentConversationFilter = typeof AgentConversationFilterSchema.Type;

const withConversationFilter =
  (filter: AgentConversationFilter | undefined) =>
  <T extends Query<"memberAgentConversation", LiveSchema>>(q: T) => {
    if (filter === "running") {
      return q.where(({ or, cmp }) =>
        or(cmp("ongoingStreamId", "IS NOT", null), cmp("generationRequestedAt", "IS NOT", null)),
      );
    }
    if (filter === "failed") return q.where("hasError", "=", true);

    return q;
  };

export const aiQueries = {
  modelProviderByType: defineQuery(
    Schema.Struct({
      provider: ModelProviderSchema,
    }),
    ({ args: { provider }, ctx }) =>
      builder.thirdPartyModelAuth
        .where("provider", "=", provider)
        .where("userId", "=", ctx.userId)
        .one(),
  ),
  modelProviders: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.thirdPartyModelAuth.where("userId", "=", ctx.userId),
  ),
  conversation: defineQuery(
    Schema.Struct({
      id: Schema.String,
    }),
    ({ args: { id }, ctx }) =>
      accessibleAgentConversationById(
        ctx,
        id,
      )(builder.memberAgentConversation)
        .where("parentId", "IS", null)
        .related("readStates", (q) => q.where("memberId", "=", ctx.memberId).one())
        .one(),
  ),
  conversations: defineQuery(
    Schema.Struct({
      filter: Schema.optional(AgentConversationFilterSchema),
    }).pipe(WithPagination({ optional: true })),
    ({ args: { filter, limit, start, dir }, ctx }) =>
      paginateOptional(
        withConversationFilter(filter)(
          accessibleAgentConversation(ctx)(builder.memberAgentConversation).where(
            "parentId",
            "IS",
            null,
          ),
        ).related("readStates", (q) => q.where("memberId", "=", ctx.memberId).one()),
        {
          limit,
          dir,
          start,
          orderBy: "lastMessageAt",
        },
      ),
  ),
  conversationEvents: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }).pipe(WithPagination({ optional: true })),
    ({ args: { conversationId, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where(({ or, cmp }) =>
            or(cmp("userMessageId", "IS NOT", null), cmp("assistantMessageId", "IS NOT", null)),
          )
          .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
            scalar: true,
          })
          .related("userMessage")
          .related("assistantMessage", (q) =>
            q.related("feedback", (feedback) => feedback.where("memberId", "=", ctx.memberId)),
          ),
        {
          limit,
          dir,
          start,
          orderBy: "sortPath",
        },
      ),
  ),
  conversationEventByMessageId: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
      messageId: Schema.String,
    }),
    ({ args: { conversationId, messageId }, ctx }) =>
      builder.memberAgentConversationEvent
        .where("conversationId", "=", conversationId)
        .where(({ or, cmp }) =>
          or(cmp("userMessageId", "=", messageId), cmp("assistantMessageId", "=", messageId)),
        )
        .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
          scalar: true,
        })
        .related("userMessage")
        .related("assistantMessage", (q) =>
          q.related("feedback", (feedback) => feedback.where("memberId", "=", ctx.memberId)),
        )
        .one(),
  ),
};
