import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId } from "./types";
import { withActorIdentity } from "./actor";
import { inAccessibleTeam, inAccessibleTeamBySession, inAccessibleTeamFull } from "./post";

type BuilderSchema = LiveSchema;

export const visibleComment =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPostComment", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.where(({ cmp, or }) =>
      or(cmp("uploadStaged", "=", false), cmp("authorId", "=", ctx.memberId)),
    );

export const inAccessiblePost =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPostComment", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.whereExists("post", inAccessibleTeam(ctx));

export const inAccessiblePostFull =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPostComment", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.whereExists("post", inAccessibleTeamFull(ctx));

export const commentReactions = <TReturn, TPinned extends string = never>(
  q: Query<"teamMessageBoardPostCommentReaction", BuilderSchema, TReturn, TPinned>,
) =>
  q
    .orderBy("createdAt", "asc")
    .related("createdByTeamMember", (tq) => tq.related("member", (mq) => mq.related("user")))
    .related("actor", withActorIdentity);

export const myCommentSub =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPostCommentThreadSubscriber", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .whereExists("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId))
      .one()
      .related("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId).one());

export const myCommentSubByTeamId =
  (ctx: WithMemberId, teamId: string) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPostCommentThreadSubscriber", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .whereExists(
        "teamMember",
        (tq) => tq.where("teamId", "=", teamId).where("memberId", "=", ctx.memberId),
        { scalar: true },
      )
      .one()
      .related("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId).one());

export const inAccessiblePostBySession =
  ({ memberId, userId, orgId }: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPostComment", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.whereExists("post", inAccessibleTeamBySession({ memberId, userId, orgId }));
