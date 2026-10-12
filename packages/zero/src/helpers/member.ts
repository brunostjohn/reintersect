import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId, WithUserId } from "./types";
import { hasName, isUser } from "./user";

type BuilderSchema = LiveSchema;

export const isActive = <TReturn, TPinned extends string = never>(
  q: Query<"member", BuilderSchema, TReturn, TPinned>,
) => q.where("deactivated", "=", false).whereExists("user", hasName);

export const isMember =
  (ctx: WithMemberId & WithUserId) =>
  <TReturn, TPinned extends string = never>(q: Query<"member", BuilderSchema, TReturn, TPinned>) =>
    q
      .where("id", "=", ctx.memberId)
      .where("deactivated", "=", false)
      .whereExists("user", isUser(ctx), { scalar: true });

export const isMemberFull =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(q: Query<"member", BuilderSchema, TReturn, TPinned>) =>
    q
      .where("id", "=", ctx.memberId)
      .where("userId", "=", ctx.userId)
      .where("organizationId", "=", ctx.orgId)
      .where("deactivated", "=", false)
      .whereExists("user", isUser(ctx), { scalar: true });

export const isAdminOrOwner =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(q: Query<"member", BuilderSchema, TReturn, TPinned>) =>
    q
      .where("id", "=", ctx.memberId)
      .where("deactivated", "=", false)
      .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")));

export const isActiveMemberByUserId =
  ({ userId, orgId }: SessionCtx) =>
  <TReturn, TPinned extends string = never>(q: Query<"member", BuilderSchema, TReturn, TPinned>) =>
    q
      .where("organizationId", "=", orgId)
      .where("userId", "=", userId)
      .where("deactivated", "=", false)
      .whereExists("user", (user) => hasName(user.where("id", "=", userId)), { scalar: true });
