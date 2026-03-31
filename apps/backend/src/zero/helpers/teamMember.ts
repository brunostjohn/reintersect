import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId } from "./types";
import { isActiveMemberByUserId, isMemberFull } from "./member";

type BuilderSchema = LiveSchema;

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

export const isTeamMemberFull =
  (ctx: SessionCtx) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
    q
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .whereExists("member", isMemberFull(ctx), { scalar: true });

export const isActiveTeamMemberBySession =
  ({ memberId, userId, orgId }: { memberId: string; userId: string; orgId: string }) =>
  <T extends Query<"teamMember", BuilderSchema>>(q: T) =>
    q
      .where("memberId", "=", memberId)
      .where("disabled", "=", false)
      .whereExists("member", isActiveMemberByUserId({ userId, orgId }));
