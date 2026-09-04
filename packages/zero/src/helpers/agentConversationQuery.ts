import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { Schema } from "effect";
import { accessibleAgentConversation, sharedAgentConversation } from "./agentConversation";

export const EXECUTE_CONVERSATIONS_CHIP_LIMIT = 10;
export const EXECUTE_CONVERSATIONS_FOR_POST_LIMIT = 20;

export const AgentConversationFilterSchema = Schema.Literal(
  "running",
  "failed",
  "sharedWithMe",
  "sharedByMe",
);

export type AgentConversationFilter = typeof AgentConversationFilterSchema.Type;

export const withConversationFilter =
  (filter: AgentConversationFilter | undefined, ctx: WithMemberId) =>
  <T extends Query<"memberAgentConversation", LiveSchema>>(q: T) => {
    if (filter === "running") {
      return q.where(({ or, cmp }) =>
        or(cmp("ongoingStreamId", "IS NOT", null), cmp("generationRequestedAt", "IS NOT", null)),
      );
    }
    if (filter === "failed") return q.where("hasError", "=", true);
    if (filter === "sharedWithMe") return q.where("memberId", "!=", ctx.memberId);
    if (filter === "sharedByMe") {
      return sharedAgentConversation()(q.where("memberId", "=", ctx.memberId));
    }

    return q;
  };

export const withConversationRelated =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"memberAgentConversation", LiveSchema, TReturn>) =>
    q
      .related("readStates", (read) => read.where("memberId", "=", ctx.memberId).one())
      .related("mutes", (mute) => mute.where("memberId", "=", ctx.memberId).one())
      .related("member", (member) => member.related("user"))
      .related("sharedWithMembers", (share) =>
        share.related("member", (member) => member.related("user")),
      )
      .related("sharedWithCircles", (share) => share.related("team"));

export const withCodingRelated = <TReturn>(
  q: Query<"memberAgentConversation", LiveSchema, TReturn>,
) =>
  q.related("codingSandbox", (sandbox) =>
    sandbox.related("repositories", (repository) => repository.orderBy("updatedAt", "desc")),
  );

export const agentMessageReactions = <
  T extends Query<"memberAgentConversationMessageReaction", LiveSchema>,
>(
  q: T,
) => q.orderBy("createdAt", "asc").related("member", (member) => member.related("user"));

export const withEventMessageRelated =
  (ctx: WithMemberId) =>
  <T extends Query<"memberAgentConversationEvent", LiveSchema>>(q: T) =>
    q
      .related("userMessage", (message) =>
        message
          .related("author", (author) => author.related("user"))
          .related("attachments", (attachment) =>
            attachment.orderBy("position", "asc").related("fileUpload"),
          )
          .related("reactions", agentMessageReactions),
      )
      .related("assistantMessage", (message) =>
        message
          .related("feedback", (feedback) => feedback.where("memberId", "=", ctx.memberId))
          .related("attachments", (attachment) =>
            attachment.orderBy("position", "asc").related("fileUpload"),
          )
          .related("reactions", agentMessageReactions)
          .related("triggeredBy", (member) => member.related("user")),
      )
      .related("systemEvent");

export const executeConversations =
  (ctx: WithMemberId) =>
  <T extends Query<"memberAgentConversation", LiveSchema>>(q: T) =>
    accessibleAgentConversation(ctx)(
      q.where("purpose", "=", "execute").where("parentId", "IS", null),
    ).orderBy("createdAt", "desc");

export const executeConversationsChip =
  (ctx: WithMemberId) =>
  <T extends Query<"memberAgentConversation", LiveSchema>>(q: T) =>
    executeConversations(ctx)(q).limit(EXECUTE_CONVERSATIONS_CHIP_LIMIT);
