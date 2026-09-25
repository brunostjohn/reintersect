import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, TeamAccess, WithMemberId } from "./types";
import { isActive, isActiveMemberByUserId, isMemberFull } from "./member";

type BuilderSchema = LiveSchema;

export const isActiveTeamMember = <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
  q.where("disabled", "=", false).whereExists("member", isActive);

export const isTeamMember =
  (ctx: WithMemberId) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
    q
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .whereExists(
        "member",
        (mq) => mq.where("id", "=", ctx.memberId).where("deactivated", "=", false),
        { scalar: true },
      );

export const isTeamMemberByTeamId =
  (ctx: WithMemberId, teamId: string) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
    isTeamMember(ctx)(q.where("teamId", "=", teamId));

export const isTeamMemberFull =
  (ctx: SessionCtx) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
    q
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .whereExists("member", isMemberFull(ctx), { scalar: true });

export const isTeamAdminOrOwner =
  (ctx: WithMemberId) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
    q
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")));

export const isActiveTeamMemberBySession =
  ({ memberId, userId, orgId }: SessionCtx) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
    q
      .where("memberId", "=", memberId)
      .where("disabled", "=", false)
      .whereExists("member", isActiveMemberByUserId({ userId, memberId, orgId }));

export const hasTeamAccessBySession =
  (ctx: SessionCtx, access: TeamAccess) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) => {
    const activeMembership = isActiveTeamMemberBySession(ctx)(q);

    if (access === "member") return activeMembership;
    if (access === "owner") return activeMembership.where("role", "=", "owner");

    return activeMembership.where(({ or, cmp }) =>
      or(cmp("role", "=", "owner"), cmp("role", "=", "admin")),
    );
  };
