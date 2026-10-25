import type { LiveSchema, Query, Row } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { AGENT_INITIATION_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
import { Schema } from "effect";
import {
  accessibleAgentConversation,
  accessibleAgentTranscriptById,
  accessibleNarrowedAgentConversation,
  sharedAgentConversation,
} from "./agentConversation";
import { failedConversations, runningConversations, withConversationState } from "./turnState";

export const EXECUTE_CONVERSATIONS_CHIP_LIMIT = 10;
export const EXECUTE_CONVERSATIONS_FOR_POST_LIMIT = 20;

export const AgentConversationFilterSchema = Schema.Literal(
  "running",
  "failed",
  "sharedWithMe",
  "sharedByMe",
  "archived",
);

export type AgentConversationFilter = typeof AgentConversationFilterSchema.Type;

export const withConversationFilter =
  (filter: AgentConversationFilter | undefined, ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversation", LiveSchema, TReturn, TPinned>,
  ) => {
    if (filter === "archived") return q.where("archivedAt", "IS NOT", null);

    const unarchived = q.where("archivedAt", "IS", null);

    if (filter === "running") return runningConversations(unarchived);
    if (filter === "failed") return failedConversations(unarchived);
    if (filter === "sharedWithMe") return unarchived.where("memberId", "!=", ctx.memberId);
    if (filter === "sharedByMe") {
      return sharedAgentConversation()(unarchived.where("memberId", "=", ctx.memberId));
    }

    return unarchived;
  };

export const withAgentInitiation = <TReturn>(
  q: Query<"memberAgentConversation", LiveSchema, TReturn>,
) =>
  q.related("systemEvents", (event) =>
    event.where("kind", "=", AGENT_INITIATION_SYSTEM_EVENT_KIND).one(),
  );

export const pendingToolApprovals = <TReturn, TPinned extends string = never>(
  q: Query<"agentToolApproval", LiveSchema, TReturn, TPinned>,
) => q.where("status", "=", "Pending");

export const withSidebarConversationRelated =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"memberAgentConversation", LiveSchema, TReturn>) =>
    withAgentInitiation(q)
      .related("toolApprovals", pendingToolApprovals)
      .related("readStates", (read) => read.where("memberId", "=", ctx.memberId).one())
      .related("mutes", (mute) => mute.where("memberId", "=", ctx.memberId).one())
      .related("sharedWithMembers", (share) => share.limit(1))
      .related("sharedWithCircles", (share) => share.limit(1))
      .related("state");

export const visibleAgentConversationPins =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"memberAgentConversationPin", LiveSchema, TReturn>) =>
    q
      .where("memberId", "=", ctx.memberId)
      .whereExists(
        "conversation",
        (conversation) =>
          accessibleNarrowedAgentConversation(ctx)(conversation).where("archivedAt", "IS", null),
        { flip: false },
      )
      .orderBy("position", "asc")
      .orderBy("id", "asc");

const relateConversation = (ctx: WithMemberId, q: Query<"memberAgentConversation", LiveSchema>) =>
  withAgentInitiation(q)
    .related("toolApprovals", pendingToolApprovals)
    .related("readStates", (read) => read.where("memberId", "=", ctx.memberId).one())
    .related("mutes", (mute) => mute.where("memberId", "=", ctx.memberId).one())
    .related("member", (member) => member.related("user"))
    .related("sharedWithMembers", (share) =>
      share.related("member", (member) => member.related("user")),
    )
    .related("sharedWithCircles", (share) => share.related("team"))
    .related("state");

export type ConversationRelatedRow = Row<ReturnType<typeof relateConversation>>;

type ConversationRelatedReturn<TReturn> = undefined extends TReturn
  ? ConversationRelatedRow | undefined
  : ConversationRelatedRow;

export const withConversationRelated =
  (ctx: WithMemberId) =>
  <TReturn>(q: Query<"memberAgentConversation", LiveSchema, TReturn>) =>
    relateConversation(ctx, q as Query<"memberAgentConversation", LiveSchema>) as Query<
      "memberAgentConversation",
      LiveSchema,
      ConversationRelatedReturn<TReturn>
    >;

export const withCodingRelated = <TReturn>(
  q: Query<"memberAgentConversation", LiveSchema, TReturn>,
) =>
  q.related("codingSandbox", (sandbox) =>
    sandbox.related("repositories", (repository) => repository.orderBy("updatedAt", "desc")),
  );

export const agentMessageReactions = <TReturn, TPinned extends string = never>(
  q: Query<"memberAgentConversationMessageReaction", LiveSchema, TReturn, TPinned>,
) => q.orderBy("createdAt", "asc").related("member", (member) => member.related("user"));

const withAssistantMessageRelated =
  (ctx: WithMemberId) =>
  <TReturn>(message: Query<"memberAgentConversationAssistantMessage", LiveSchema, TReturn>) =>
    message
      .related("feedback", (feedback) => feedback.where("memberId", "=", ctx.memberId))
      .related("attachments", (attachment) =>
        attachment.orderBy("position", "asc").related("fileUpload"),
      )
      .related("reactions", agentMessageReactions)
      .related("triggeredBy", (member) => member.related("user"));

export const withEventMessageRelated =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversationEvent", LiveSchema, TReturn, TPinned>,
  ) =>
    q
      .related("userMessage", (message) =>
        message
          .related("author", (author) => author.related("user"))
          .related("attachments", (attachment) =>
            attachment.orderBy("position", "asc").related("fileUpload"),
          )
          .related("reactions", agentMessageReactions),
      )
      .related("assistantMessage", (message) => withAssistantMessageRelated(ctx)(message))
      .related("assistantSegment", (segment) =>
        segment.related("assistantMessage", (message) => withAssistantMessageRelated(ctx)(message)),
      )
      .related("systemEvent", (systemEvent) =>
        systemEvent.related("actor", (actor) => actor.related("user")),
      );

export const accessibleAgentConversationEvents =
  (ctx: WithMemberId, conversationId: string) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversationEvent", LiveSchema, TReturn, TPinned>,
  ) =>
    q
      .where("conversationId", "=", conversationId)
      .whereExists("conversation", accessibleAgentTranscriptById(ctx, conversationId), {
        flip: false,
      });

const executeRuns = <TReturn, TPinned extends string = never>(
  q: Query<"memberAgentConversation", LiveSchema, TReturn, TPinned>,
) => q.where("purpose", "=", "execute").where("parentId", "IS", null);

export const executeConversations =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversation", LiveSchema, TReturn, TPinned>,
  ) =>
    accessibleAgentConversation(ctx)(executeRuns(q)).orderBy("createdAt", "desc");

export const executeConversationsChip =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversation", LiveSchema, TReturn, TPinned>,
  ) =>
    withConversationState(accessibleNarrowedAgentConversation(ctx)(executeRuns(q)))
      .orderBy("createdAt", "desc")
      .limit(EXECUTE_CONVERSATIONS_CHIP_LIMIT);
