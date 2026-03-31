import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId } from "./types";
import { inAccessibleTeam, inAccessibleTeamBySession, inAccessibleTeamFull } from "./post";

type BuilderSchema = LiveSchema;

export const inAccessiblePost =
  (ctx: WithMemberId) =>
  <T extends Query<"teamMessageBoardPostComment", BuilderSchema>>(q: T) =>
    q.whereExists("post", inAccessibleTeam(ctx));

export const inAccessiblePostFull =
  (ctx: SessionCtx) =>
  <T extends Query<"teamMessageBoardPostComment", BuilderSchema>>(q: T) =>
    q.whereExists("post", inAccessibleTeamFull(ctx));

export const commentReactions = <
  T extends Query<"teamMessageBoardPostCommentReaction", BuilderSchema>,
>(
  q: T,
) => q.related("createdByTeamMember", (tq) => tq.related("member", (mq) => mq.related("user")));

export const myCommentSub =
  (ctx: WithMemberId) =>
  <T extends Query<"teamMessageBoardPostCommentThreadSubscriber", BuilderSchema>>(q: T) =>
    q
      .whereExists("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId), { scalar: true })
      .one()
      .related("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId).one());

export const inAccessiblePostBySession =
  ({ memberId, userId, orgId }: { memberId: string; userId: string; orgId: string }) =>
  <T extends Query<"teamMessageBoardPostComment", BuilderSchema>>(q: T) =>
    q.whereExists("post", inAccessibleTeamBySession({ memberId, userId, orgId }));
