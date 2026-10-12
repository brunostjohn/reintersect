import type { QueryResultType } from "@reintersect/database/zero";
import { UlidSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  bySlug,
  hasAccessToTeam,
  hasActiveTeamMemberBySession,
  isActiveTeamMember,
  isTeamMember,
} from "#helpers/index";

export const circleQueries = {
  byId: defineQuery(
    Schema.Struct({
      circleId: Schema.String,
    }),
    ({ args: { circleId }, ctx }) => hasAccessToTeam(ctx, circleId)(builder.team).one(),
  ),
  members: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
      searchValue: Schema.UndefinedOr(Schema.String),
    }),
    ({ args: { circleSlug, searchValue }, ctx }) =>
      isActiveTeamMember(
        builder.teamMember.whereExists("team", (q) =>
          bySlug(ctx, circleSlug)(q).whereExists("teamMembers", isTeamMember(ctx)),
        ),
      )
        .related("member", (q) =>
          q.related("user", (q) =>
            (searchValue?.trim()?.length ?? 0) > 0
              ? q.where(({ or, cmp }) =>
                  or(
                    cmp("firstName", "ILIKE", `%${searchValue}%`),
                    cmp("lastName", "ILIKE", `%${searchValue}%`),
                    cmp("email", "ILIKE", `%${searchValue}%`),
                  ),
                )
              : q,
          ),
        )
        .orderBy("createdAt", "desc"),
  ),
  findBySlug: defineQuery(
    Schema.Struct({
      teamSlug: Schema.String,
    }),
    ({ args: { teamSlug }, ctx }) =>
      hasActiveTeamMemberBySession(ctx)(bySlug(ctx, teamSlug)(builder.team)).one(),
  ),
  meMember: defineQuery(
    Schema.Struct({
      teamSlug: Schema.String,
    }),
    ({ args: { teamSlug }, ctx }) =>
      builder.teamMember
        .where("memberId", "=", ctx.memberId)
        .whereExists("team", bySlug(ctx, teamSlug))
        .one(),
  ),
  myCircles: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.teamMember
      .where("memberId", "=", ctx.memberId)
      .where("disabled", "=", false)
      .whereExists(
        "member",
        (q) => q.where("id", "=", ctx.memberId).where("deactivated", "=", false),
        { scalar: true },
      )
      .where("teamId", "!=", "null")
      .orderBy("createdAt", "desc")
      .related("team", (q) =>
        q.related("messageBoardActivity", (q) =>
          q.where("actorId", "!=", ctx.memberId).orderBy("id", "desc").one(),
        ),
      ),
  ),
  unseenActivityByPost: defineQuery(
    Schema.Struct({
      afterActivityId: Schema.optional(UlidSchema),
      teamId: Schema.String,
    }),
    ({ args: { afterActivityId, teamId }, ctx }) =>
      builder.teamMessageBoardEvent
        .where("teamId", "=", teamId)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .whereExists("activity", (activity) =>
          afterActivityId === undefined
            ? activity.where("actorId", "!=", ctx.memberId)
            : activity.where("actorId", "!=", ctx.memberId).where("id", ">", afterActivityId),
        )
        .related("activity", (activity) =>
          (afterActivityId === undefined
            ? activity.where("actorId", "!=", ctx.memberId)
            : activity.where("actorId", "!=", ctx.memberId).where("id", ">", afterActivityId)
          )
            .orderBy("id", "desc")
            .one(),
        )
        .related("subscribers", (subscriber) =>
          subscriber
            .whereExists(
              "teamMember",
              (teamMember) =>
                teamMember.where("teamId", "=", teamId).where("memberId", "=", ctx.memberId),
              { scalar: true },
            )
            .one(),
        ),
  ),
  thisCircle: defineQuery(
    Schema.Struct({
      circleSlug: Schema.String,
    }),
    ({ args: { circleSlug }, ctx }) =>
      builder.team
        .where("slug", "=", circleSlug)
        .where("orgId", "=", ctx.orgId)
        .whereExists("teamMembers", isTeamMember(ctx))
        .related("teamMembers", (q) =>
          isActiveTeamMember(q)
            .related("member", (q) => q.related("user").one())
            .where("memberId", "!=", ctx.memberId)
            .orderBy("createdAt", "desc"),
        )
        .related("bookmarks", (bookmark) =>
          bookmark.orderBy("position", "asc").orderBy("id", "asc"),
        )
        .one(),
  ),
};

export type CircleByIdResult = QueryResultType<typeof circleQueries.byId>;
export type CircleMembersResult = QueryResultType<typeof circleQueries.members>;
export type FindCircleBySlugResult = QueryResultType<typeof circleQueries.findBySlug>;
export type MeMemberResult = QueryResultType<typeof circleQueries.meMember>;
export type MyCirclesResult = QueryResultType<typeof circleQueries.myCircles>;
export type ThisCircleResult = QueryResultType<typeof circleQueries.thisCircle>;
