import type { LiveSchema, Query, SharePermission } from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { sharePermissionsAtLeast } from "./sharePermission";
import { isTeamMember } from "./teamMember";

type BuilderSchema = LiveSchema;

const READABLE_PERMISSIONS = sharePermissionsAtLeast("read");
const REACTABLE_PERMISSIONS = sharePermissionsAtLeast("read");
const WRITABLE_PERMISSIONS = sharePermissionsAtLeast("readWrite");

const agentConversationWithGrant =
  (ctx: WithMemberId, permissions: SharePermission[]) =>
  <TReturn>(q: Query<"memberAgentConversation", BuilderSchema, TReturn>) =>
    q.where("deletedAt", "IS", null).where(({ cmp, exists, or }) =>
      or(
        cmp("memberId", "=", ctx.memberId),
        exists("sharedWithMembers", (share) =>
          share.where("memberId", "=", ctx.memberId).where("permission", "IN", permissions),
        ),
        exists("sharedWithCircles", (share) =>
          share
            .where("permission", "IN", permissions)
            .whereExists("team", (team) => team.whereExists("teamMembers", isTeamMember(ctx))),
        ),
      ),
    );

const agentConversationWithGrantById =
  (ctx: WithMemberId, permissions: SharePermission[], conversationId: string) =>
  <T extends Query<"memberAgentConversation", BuilderSchema>>(q: T) =>
    q
      .where("id", "=", conversationId)
      .where("deletedAt", "IS", null)
      .where(({ cmp, exists, or }) =>
        or(
          cmp("memberId", "=", ctx.memberId),
          exists(
            "sharedWithMembers",
            (share) =>
              share
                .where("conversationId", "=", conversationId)
                .where("memberId", "=", ctx.memberId)
                .where("permission", "IN", permissions),
            { scalar: true },
          ),
          exists("sharedWithCircles", (share) =>
            share
              .where("permission", "IN", permissions)
              .whereExists("team", (team) => team.whereExists("teamMembers", isTeamMember(ctx))),
          ),
        ),
      );

export const ownedAgentConversation =
  (ctx: WithMemberId) =>
  <T extends Query<"memberAgentConversation", BuilderSchema>>(q: T) =>
    q.where("memberId", "=", ctx.memberId).where("deletedAt", "IS", null);

export const ownedAgentConversationById =
  (ctx: WithMemberId, conversationId: string) =>
  <T extends Query<"memberAgentConversation", BuilderSchema>>(q: T) =>
    ownedAgentConversation(ctx)(q.where("id", "=", conversationId));

export const accessibleAgentConversation = (ctx: WithMemberId) =>
  agentConversationWithGrant(ctx, READABLE_PERMISSIONS);

export const accessibleAgentConversationById = (ctx: WithMemberId, conversationId: string) =>
  agentConversationWithGrantById(ctx, READABLE_PERMISSIONS, conversationId);

export const reactableAgentConversation = (ctx: WithMemberId) =>
  agentConversationWithGrant(ctx, REACTABLE_PERMISSIONS);

export const reactableAgentConversationById = (ctx: WithMemberId, conversationId: string) =>
  agentConversationWithGrantById(ctx, REACTABLE_PERMISSIONS, conversationId);

export const sharedAgentConversation =
  () =>
  <T extends Query<"memberAgentConversation", BuilderSchema>>(q: T) =>
    q.where(({ exists, or }) => or(exists("sharedWithMembers"), exists("sharedWithCircles")));

export const writableAgentConversation = (ctx: WithMemberId) =>
  agentConversationWithGrant(ctx, WRITABLE_PERMISSIONS);

export const writableAgentConversationById = (ctx: WithMemberId, conversationId: string) =>
  agentConversationWithGrantById(ctx, WRITABLE_PERMISSIONS, conversationId);
