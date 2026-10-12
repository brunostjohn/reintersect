import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, TeamAccess, WithMemberId } from "./types";
import { isActive, isActiveMemberByUserId, isMemberFull } from "./member";

type BuilderSchema = LiveSchema;

export const isActiveTeamMember = <TReturn, TPinned extends string = never>(
  q: Query<"teamMember", BuilderSchema, TReturn, TPinned>,
) => q.where("disabled", "=", false).whereExists("member", isActive);

export const isTeamMember =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMember", BuilderSchema, TReturn, TPinned>,
  ) =>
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
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMember", BuilderSchema, TReturn, TPinned>,
  ) =>
    isTeamMember(ctx)(q.where("teamId", "=", teamId));

export const isTeamMemberFull =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMember", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .whereExists("member", isMemberFull(ctx), { scalar: true });

export const isTeamAdminOrOwner =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMember", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")));

export const isActiveTeamMemberBySession =
  ({ memberId, userId, orgId }: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMember", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .where("memberId", "=", memberId)
      .where("disabled", "=", false)
      .whereExists("member", isActiveMemberByUserId({ userId, memberId, orgId }), {
        scalar: true,
      });

export const hasTeamAccessBySession =
  (ctx: SessionCtx, access: TeamAccess) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMember", BuilderSchema, TReturn, TPinned>,
  ) => {
    const activeMembership = isActiveTeamMemberBySession(ctx)(q);

    if (access === "member") return activeMembership;
    if (access === "owner") return activeMembership.where("role", "=", "owner");

    return activeMembership.where(({ or, cmp }) =>
      or(cmp("role", "=", "owner"), cmp("role", "=", "admin")),
    );
  };
