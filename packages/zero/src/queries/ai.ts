import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  AgentConversationFilterSchema,
  accessibleAgentConversation,
  accessibleAgentConversationById,
  EXECUTE_CONVERSATIONS_FOR_POST_LIMIT,
  executeConversations,
  hasAccessToTeam,
  paginateOptional,
  WithPagination,
  withConversationFilter,
  withConversationRelated,
  withEventMessageRelated,
} from "#helpers/index";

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
      withConversationRelated(ctx)(
        accessibleAgentConversationById(
          ctx,
          id,
        )(builder.memberAgentConversation).where("parentId", "IS", null),
      ).one(),
  ),
  conversationsForPost: defineQuery(
    Schema.Struct({
      postId: Schema.String,
      teamId: Schema.String,
    }),
    ({ args: { postId, teamId }, ctx }) =>
      executeConversations(ctx)(
        builder.memberAgentConversation
          .where("initiatedFromPostId", "=", postId)
          .whereExists(
            "initiatedFromPost",
            (post) =>
              post
                .where("id", "=", postId)
                .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
            { scalar: true },
          ),
      )
        .related("member", (member) => member.related("user"))
        .related("mutes", (mute) => mute.where("memberId", "=", ctx.memberId).one())
        .related("assistantMessages", (message) => message.orderBy("createdAt", "desc").limit(1))
        .limit(EXECUTE_CONVERSATIONS_FOR_POST_LIMIT),
  ),
  conversations: defineQuery(
    Schema.Struct({
      filter: Schema.optional(AgentConversationFilterSchema),
    }).pipe(WithPagination({ optional: true })),
    ({ args: { filter, limit, start, dir }, ctx }) =>
      paginateOptional(
        withConversationRelated(ctx)(
          withConversationFilter(
            filter,
            ctx,
          )(
            accessibleAgentConversation(ctx)(builder.memberAgentConversation).where(
              "parentId",
              "IS",
              null,
            ),
          ),
        ),
        {
          limit,
          dir,
          start,
          orderBy: "lastMessageAt",
        },
      ),
  ),
  sidebarConversations: defineQuery(
    Schema.Struct({}).pipe(WithPagination({ optional: true })),
    ({ args: { limit, start, dir }, ctx }) =>
      paginateOptional(
        builder.memberAgentConversationParticipant
          .where("memberId", "=", ctx.memberId)
          .whereExists("conversation", (conversation) =>
            accessibleAgentConversation(ctx)(conversation).where("parentId", "IS", null),
          )
          .related("conversation", (conversation) =>
            conversation
              .related("readStates", (read) => read.where("memberId", "=", ctx.memberId).one())
              .related("mutes", (mute) => mute.where("memberId", "=", ctx.memberId).one())
              .related("member", (member) => member.related("user"))
              .related("sharedWithMembers", (share) =>
                share.related("member", (member) => member.related("user")),
              )
              .related("sharedWithCircles", (share) => share.related("team")),
          ),
        {
          limit,
          dir,
          start,
          orderBy: "lastParticipatedAt",
        },
      ),
  ),
  conversationEvents: defineQuery(
    Schema.Struct({
      conversationId: Schema.String,
    }).pipe(WithPagination({ optional: true })),
    ({ args: { conversationId, limit, start, dir }, ctx }) =>
      paginateOptional(
        withEventMessageRelated(ctx)(
          builder.memberAgentConversationEvent
            .where("conversationId", "=", conversationId)
            .where(({ or, cmp }) =>
              or(cmp("userMessageId", "IS NOT", null), cmp("assistantMessageId", "IS NOT", null)),
            )
            .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
              scalar: true,
            }),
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
      withEventMessageRelated(ctx)(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where(({ or, cmp }) =>
            or(cmp("userMessageId", "=", messageId), cmp("assistantMessageId", "=", messageId)),
          )
          .whereExists("conversation", accessibleAgentConversationById(ctx, conversationId), {
            scalar: true,
          }),
      ).one(),
  ),
};
