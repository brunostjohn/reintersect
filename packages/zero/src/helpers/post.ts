import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId } from "./types";
import { withActorIdentity } from "./actor";
import { hasAccess, hasAccessFull, hasActiveTeamMemberBySession } from "./team";

type BuilderSchema = LiveSchema;

export const inAccessibleTeam =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPost", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.whereExists("team", hasAccess(ctx));

export const inAccessibleTeamFull =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPost", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.whereExists("team", hasAccessFull(ctx));

export const postReactions = <TReturn, TPinned extends string = never>(
  q: Query<"teamMessageBoardPostReaction", BuilderSchema, TReturn, TPinned>,
) =>
  q
    .orderBy("createdAt", "asc")
    .related("createdByTeamMember", (tq) => tq.related("member", (mq) => mq.related("user")))
    .related("actor", withActorIdentity);

export const topCommenters = <TReturn, TPinned extends string = never>(
  q: Query<"teamMessageBoardPostTopCommenter", BuilderSchema, TReturn, TPinned>,
) => q.orderBy("rank", "asc").related("member", (mq) => mq.related("user").one());

export const myPostSub =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPostSubscriber", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .whereExists("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId))
      .one()
      .related("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId).one());

export const myPostSubByTeamId =
  (ctx: WithMemberId, teamId: string) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPostSubscriber", BuilderSchema, TReturn, TPinned>,
  ) =>
    q
      .whereExists(
        "teamMember",
        (tq) => tq.where("teamId", "=", teamId).where("memberId", "=", ctx.memberId),
        { scalar: true },
      )
      .one()
      .related("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId).one());

export const inAccessibleTeamBySession =
  (context: SessionCtx) =>
  <TReturn, TPinned extends string = never>(
    q: Query<"teamMessageBoardPost", BuilderSchema, TReturn, TPinned>,
  ) =>
    q.whereExists("team", hasActiveTeamMemberBySession(context));
