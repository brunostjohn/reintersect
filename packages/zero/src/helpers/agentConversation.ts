import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";

type BuilderSchema = LiveSchema;

export const accessibleAgentConversation =
  (ctx: WithMemberId) =>
  <T extends Query<"memberAgentConversation", BuilderSchema>>(q: T) =>
    q.where("memberId", "=", ctx.memberId).where("deletedAt", "IS", null);

export const accessibleAgentConversationById =
  (ctx: WithMemberId, conversationId: string) =>
  <T extends Query<"memberAgentConversation", BuilderSchema>>(q: T) =>
    accessibleAgentConversation(ctx)(q.where("id", "=", conversationId));
