import type { ExpressionBuilder, LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId } from "./types";
import { isActive, isActiveMemberByUserId } from "./member";

export const directMessagesWith =
  (ctx: SessionCtx, personId: string) =>
  ({ and, cmp, exists, or }: ExpressionBuilder<"memberChatMessage", LiveSchema>) =>
    or(
      and(
        cmp("fromMemberId", "=", ctx.memberId),
        cmp("toMemberId", "=", personId),
        exists("fromMember", isActiveMemberByUserId(ctx), { scalar: true }),
        exists("toMember", (member) => isActive(member.where("id", "=", personId)), {
          scalar: true,
        }),
      ),
      and(
        cmp("fromMemberId", "=", personId),
        cmp("toMemberId", "=", ctx.memberId),
        exists("fromMember", (member) => isActive(member.where("id", "=", personId)), {
          scalar: true,
        }),
        exists("toMember", isActiveMemberByUserId(ctx), { scalar: true }),
      ),
    );

export const ownDirectMessage =
  (ctx: SessionCtx) =>
  ({ and, cmp, exists, or }: ExpressionBuilder<"memberChatMessage", LiveSchema>) =>
    or(
      and(
        cmp("fromMemberId", "=", ctx.memberId),
        exists("fromMember", isActiveMemberByUserId(ctx), { scalar: true }),
        exists("toMember", (member) => isActive(member)),
      ),
      and(
        cmp("toMemberId", "=", ctx.memberId),
        exists("toMember", isActiveMemberByUserId(ctx), { scalar: true }),
        exists("fromMember", (member) => isActive(member)),
      ),
    );

export const visibleDirectMessage =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"memberChatMessage", LiveSchema, TReturn, TPinned>,
  ) =>
    q.where(({ cmp, or }) =>
      or(cmp("uploadStaged", "=", false), cmp("fromMemberId", "=", ctx.memberId)),
    );

export const publishedDirectMessage = <TReturn, TPinned extends string = never>(
  q: Query<"memberChatMessage", LiveSchema, TReturn, TPinned>,
) => q.where("uploadStaged", "=", false);
