import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { paginateOptional, WithPagination } from "#helpers/index";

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
      builder.memberAgentConversation
        .where("id", "=", id)
        .where("memberId", "=", ctx.memberId)
        .where("parentId", "IS", null)
        .one(),
  ),
  conversations: defineQuery(
    Schema.Struct({}).pipe(WithPagination({ optional: true })),
    ({ args: { limit, start, dir }, ctx }) =>
      paginateOptional(builder.memberAgentConversation.where("memberId", "=", ctx.memberId), {
        limit,
        dir,
        start,
      }),
  ),
  conversationMessages: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }).pipe(WithPagination({ optional: true })),
    ({ args: { conversationId, limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.memberAgentConversationMessage
          .where("memberAgentConversationId", "=", conversationId)
          .whereExists("memberAgentConversation", (q) => q.where("memberId", "=", ctx.memberId), {
            scalar: true,
          }),
        {
          limit,
          dir,
          start,
        },
      ),
  ),
};
