import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId } from "./types";
import { withActorIdentity } from "./actor";
import { hasAccess, hasAccessFull, hasActiveTeamMemberBySession } from "./team";

type BuilderSchema = LiveSchema;

export const inAccessibleTeam =
  (ctx: WithMemberId) =>
  <T extends Query<"teamMessageBoardPost", BuilderSchema>>(q: T) =>
    q.whereExists("team", hasAccess(ctx));

export const inAccessibleTeamFull =
  (ctx: SessionCtx) =>
  <T extends Query<"teamMessageBoardPost", BuilderSchema>>(q: T) =>
    q.whereExists("team", hasAccessFull(ctx));

export const postReactions = <T extends Query<"teamMessageBoardPostReaction", BuilderSchema>>(
  q: T,
) =>
  q
    .orderBy("createdAt", "asc")
    .related("createdByTeamMember", (tq) => tq.related("member", (mq) => mq.related("user")))
    .related("actor", withActorIdentity);

export const topCommenters = <T extends Query<"teamMessageBoardPostTopCommenter", BuilderSchema>>(
  q: T,
) => q.orderBy("rank", "asc").related("member", (mq) => mq.related("user").one());

export const myPostSub =
  (ctx: WithMemberId) =>
  <T extends Query<"teamMessageBoardPostSubscriber", BuilderSchema>>(q: T) =>
    q
      .whereExists("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId))
      .one()
      .related("teamMember", (tq) => tq.where("memberId", "=", ctx.memberId).one());

export const inAccessibleTeamBySession =
  (context: SessionCtx) =>
  <T extends Query<"teamMessageBoardPost", BuilderSchema>>(q: T) =>
    q.whereExists("team", hasActiveTeamMemberBySession(context));
