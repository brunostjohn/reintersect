import type {
  ExpressionBuilder,
  LiveSchema,
  Query,
  SharePermission,
} from "@reintersect/database/zero";
import type { WithMemberId } from "./types";
import { sharePermissionsAtLeast } from "./sharePermission";
import { isTeamMember } from "./teamMember";

type BuilderSchema = LiveSchema;

type ConversationConditions = ExpressionBuilder<"memberAgentConversation", BuilderSchema>;

const READABLE_PERMISSIONS = sharePermissionsAtLeast("read");
const REACTABLE_PERMISSIONS = sharePermissionsAtLeast("read");
const WRITABLE_PERMISSIONS = sharePermissionsAtLeast("readWrite");

interface GrantArmsOptions {
  readonly ctx: WithMemberId;
  readonly permissions: SharePermission[];
  readonly conversationId?: string;
}

const grantArms = (
  { ctx, permissions, conversationId }: GrantArmsOptions,
  { cmp, exists, or }: ConversationConditions,
) =>
  or(
    cmp("memberId", "=", ctx.memberId),
    conversationId === undefined
      ? exists("sharedWithMembers", (share) =>
          share.where("memberId", "=", ctx.memberId).where("permission", "IN", permissions),
        )
      : exists(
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
  );

const rootGrant = (options: GrantArmsOptions, conditions: ConversationConditions) =>
  conditions.and(conditions.cmp("parentId", "IS", null), grantArms(options, conditions));

const rootOrSubagentGrant = (options: GrantArmsOptions, conditions: ConversationConditions) =>
  conditions.or(
    rootGrant(options, conditions),
    conditions.exists("parent", (parent) =>
      parent
        .where("deletedAt", "IS", null)
        .where((parentConditions) =>
          rootGrant({ ctx: options.ctx, permissions: options.permissions }, parentConditions),
        ),
    ),
  );

const agentConversationWithGrant =
  (ctx: WithMemberId, permissions: SharePermission[]) =>
  <TReturn>(q: Query<"memberAgentConversation", BuilderSchema, TReturn>) =>
    q
      .where("deletedAt", "IS", null)
      .where((conditions) => rootGrant({ ctx, permissions }, conditions));

interface GrantByIdOptions {
  readonly ctx: WithMemberId;
  readonly permissions: SharePermission[];
  readonly conversationId: string;
  readonly subagents: boolean;
}

const agentConversationWithGrantById =
  ({ ctx, permissions, conversationId, subagents }: GrantByIdOptions) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversation", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .where("id", "=", conversationId)
      .where("deletedAt", "IS", null)
      .where((conditions) =>
        subagents
          ? rootOrSubagentGrant({ ctx, permissions, conversationId }, conditions)
          : rootGrant({ ctx, permissions, conversationId }, conditions),
      );

export const ownedAgentConversation =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversation", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .where("memberId", "=", ctx.memberId)
      .where("deletedAt", "IS", null)
      .where("parentId", "IS", null);

export const ownedAgentConversationById =
  (ctx: WithMemberId, conversationId: string) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversation", BuilderSchema, TReturn, TPinned>,
  ) =>
    ownedAgentConversation(ctx)(q.where("id", "=", conversationId));

export const accessibleAgentConversation = (ctx: WithMemberId) =>
  agentConversationWithGrant(ctx, READABLE_PERMISSIONS);

export const accessibleAgentConversationById = (ctx: WithMemberId, conversationId: string) =>
  agentConversationWithGrantById({
    ctx,
    permissions: READABLE_PERMISSIONS,
    conversationId,
    subagents: false,
  });

export const accessibleAgentTranscriptById = (ctx: WithMemberId, conversationId: string) =>
  agentConversationWithGrantById({
    ctx,
    permissions: READABLE_PERMISSIONS,
    conversationId,
    subagents: true,
  });

export const reactableAgentConversation = (ctx: WithMemberId) =>
  agentConversationWithGrant(ctx, REACTABLE_PERMISSIONS);

export const reactableAgentConversationById = (ctx: WithMemberId, conversationId: string) =>
  agentConversationWithGrantById({
    ctx,
    permissions: REACTABLE_PERMISSIONS,
    conversationId,
    subagents: false,
  });

export const sharedAgentConversation =
  () =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberAgentConversation", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.where(({ exists, or }) => or(exists("sharedWithMembers"), exists("sharedWithCircles")));

export const writableAgentConversation = (ctx: WithMemberId) =>
  agentConversationWithGrant(ctx, WRITABLE_PERMISSIONS);

export const writableAgentConversationById = (ctx: WithMemberId, conversationId: string) =>
  agentConversationWithGrantById({
    ctx,
    permissions: WRITABLE_PERMISSIONS,
    conversationId,
    subagents: false,
  });
