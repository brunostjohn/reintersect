import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId, WithUserId } from "./types";
import { hasName, isUser } from "./user";

type BuilderSchema = LiveSchema;

export const isActive = <T extends Query<"member", BuilderSchema>>(q: T) =>
  q.where("deactivated", "=", false).whereExists("user", hasName);

export const isMember =
  (ctx: WithMemberId & WithUserId) =>
  <T extends Query<"member", BuilderSchema>>(q: T) =>
    q
      .where("id", "=", ctx.memberId)
      .where("deactivated", "=", false)
      .whereExists("user", isUser(ctx), { scalar: true });

export const isMemberFull =
  (ctx: SessionCtx) =>
  <T extends Query<"member", BuilderSchema>>(q: T) =>
    q
      .where("id", "=", ctx.memberId)
      .where("userId", "=", ctx.userId)
      .where("organizationId", "=", ctx.orgId)
      .where("deactivated", "=", false)
      .whereExists("user", isUser(ctx), { scalar: true });

export const isAdminOrOwner =
  (ctx: WithMemberId) =>
  <T extends Query<"member", BuilderSchema>>(q: T) =>
    q
      .where("id", "=", ctx.memberId)
      .where("deactivated", "=", false)
      .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")));

export const isActiveMemberByUserId =
  ({ userId, orgId }: { userId: string; orgId: string }) =>
  <T extends Query<"member", BuilderSchema>>(q: T) =>
    q
      .where("organizationId", "=", orgId)
      .where("userId", "=", userId)
      .where("deactivated", "=", false)
      .whereExists("user", hasName);
