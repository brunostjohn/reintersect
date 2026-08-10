import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId, WithOrgId } from "./types";
import {
  isActiveTeamMemberBySession,
  isTeamMember,
  isTeamMemberByTeamId,
  isTeamMemberFull,
} from "./teamMember";

type BuilderSchema = LiveSchema;

export const hasAccess =
  (ctx: WithMemberId) =>
  <T extends Query<"team", BuilderSchema>>(q: T) =>
    q.whereExists("teamMembers", isTeamMember(ctx));

export const hasAccessToTeam =
  (ctx: WithMemberId, teamId: string) =>
  <T extends Query<"team", BuilderSchema>>(q: T) =>
    q
      .where("id", "=", teamId)
      .whereExists("teamMembers", isTeamMemberByTeamId(ctx, teamId), { scalar: true });

export const hasAccessFull =
  (ctx: SessionCtx) =>
  <T extends Query<"team", BuilderSchema>>(q: T) =>
    q.whereExists("teamMembers", isTeamMemberFull(ctx));

export const bySlug =
  (ctx: WithOrgId, slug: string) =>
  <T extends Query<"team", BuilderSchema>>(q: T) =>
    q.where("slug", "=", slug).where("orgId", "=", ctx.orgId);

export const hasActiveTeamMemberBySession =
  ({ memberId, userId, orgId }: SessionCtx) =>
  <T extends Query<"team", BuilderSchema>>(q: T) =>
    q.whereExists("teamMembers", isActiveTeamMemberBySession({ memberId, userId, orgId }));
