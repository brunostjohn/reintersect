import type { QueryResultType } from "@reintersect/database/zero";
import type { SessionCtx } from "#helpers/index";
import { UlidSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  bySlug,
  hasAccess,
  hasAccessToTeam,
  hasActiveTeamMemberBySession,
  isActive,
  isActiveTeamMember,
  isTeamMember,
  matchesPersonSearch,
  PaginationDir,
  paginate,
  SEARCH_TERM_MAX_LENGTH,
  withConnectionPeers,
  withReadState,
  withTeamHead,
} from "#helpers/index";

export const CIRCLE_MENTION_NOTIFICATION_TYPES = [
  "person-mentioned-in-post",
  "person-mentioned-in-comment",
] as const;
export const CIRCLE_MENTIONS_LIMIT = 200;
export const CIRCLE_PARTICIPANT_TEAMS_MAX = 200;
export const CIRCLE_PARTICIPANTS_LIMIT = 500;
export const THIS_CIRCLE_MEMBERS_LIMIT = 12;

const CIRCLE_MEMBER_ORDER = ["joinedAt", "id"] as const;

const CircleMemberFilterArgs = Schema.Struct({
  circleSlug: Schema.String,
  search: Schema.optional(Schema.String.pipe(Schema.maxLength(SEARCH_TERM_MAX_LENGTH))),
  role: Schema.optional(Schema.Literal("admins", "members")),
  excludeSelf: Schema.optional(Schema.Boolean),
});

const CircleMemberPageArgs = Schema.extend(
  CircleMemberFilterArgs,
  Schema.Struct({
    limit: Schema.Number,
    dir: PaginationDir,
    start: Schema.NullOr(Schema.Struct({ id: Schema.String, joinedAt: Schema.Number })),
  }),
);

const CircleMemberRowArgs = Schema.extend(
  CircleMemberFilterArgs,
  Schema.Struct({ memberId: Schema.String }),
);

type CircleMemberFilter = typeof CircleMemberFilterArgs.Type;

const joinedCircleMembers = (
  ctx: SessionCtx,
  { circleSlug, search, role, excludeSelf }: CircleMemberFilter,
) => {
  const joined = isActiveTeamMember(
    builder.teamMember.whereExists("team", (team) =>
      bySlug(ctx, circleSlug)(team).whereExists("teamMembers", isTeamMember(ctx)),
    ),
  )
    .where("joinedAt", "IS NOT", null)
    .related("member", (member) => member.related("user"))
    .related("readState");
  const searched =
    (search?.trim() ?? "").length > 0
      ? joined.whereExists("member", (member) =>
          member.whereExists("user", matchesPersonSearch(search)),
        )
      : joined;
  const withoutSelf =
    excludeSelf === true ? searched.where("memberId", "!=", ctx.memberId) : searched;

  if (role === "admins") return withoutSelf.where("role", "IN", ["owner", "admin"]);
  if (role === "members") return withoutSelf.where("role", "=", "member");

  return withoutSelf;
};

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
  memberPage: defineQuery(CircleMemberPageArgs, ({ args: { limit, dir, start, ...filter }, ctx }) =>
    paginate(joinedCircleMembers(ctx, filter), {
      limit,
      dir,
      start,
      orderBy: CIRCLE_MEMBER_ORDER,
    }),
  ),
  memberRow: defineQuery(CircleMemberRowArgs, ({ args: { memberId, ...filter }, ctx }) =>
    joinedCircleMembers(ctx, filter).where("memberId", "=", memberId).one(),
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
      withReadState(
        builder.teamMember
          .where("memberId", "=", ctx.memberId)
          .whereExists("team", bySlug(ctx, teamSlug)),
      ).one(),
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
      .related("readState")
      .related("team", (q) =>
        withTeamHead(q).related("messageBoardActivity", (q) =>
          q.where("actorId", "!=", ctx.memberId).orderBy("id", "desc").one(),
        ),
      ),
  ),
  waitingOnMe: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.conversationMember
      .where("memberId", "=", ctx.memberId)
      .where("waitingOn", "=", true)
      .whereExists(
        "team",
        (team) => team.whereExists("teamMembers", isTeamMember(ctx), { flip: false }),
        { flip: false },
      )
      .related("card")
      .orderBy("waitingSince", "desc"),
  ),
  myUnreadMentions: defineQuery(Schema.Undefined, ({ ctx }) =>
    builder.notification
      .where("memberId", "=", ctx.memberId)
      .where("isRead", "=", false)
      .where("isArchived", "=", false)
      .where("notificationType", "IN", [...CIRCLE_MENTION_NOTIFICATION_TYPES])
      .orderBy("createdAt", "desc")
      .limit(CIRCLE_MENTIONS_LIMIT),
  ),
  recentParticipants: defineQuery(
    Schema.Struct({
      teamIds: Schema.Array(Schema.String).pipe(Schema.maxItems(CIRCLE_PARTICIPANT_TEAMS_MAX)),
      since: Schema.Int,
    }),
    ({ args: { teamIds, since }, ctx }) =>
      builder.conversationMember
        .where("teamId", "IN", [...teamIds])
        .where("memberId", "!=", ctx.memberId)
        .where("lastMessageAt", ">=", since)
        .whereExists("team", (team) => hasAccess(ctx)(team.where("visibility", "=", "public")))
        .whereExists("member", isActive)
        .related("member", (member) => member.related("user"))
        .orderBy("lastMessageAt", "desc")
        .limit(CIRCLE_PARTICIPANTS_LIMIT),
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
      withTeamHead(
        withConnectionPeers(
          builder.team
            .where("slug", "=", circleSlug)
            .where("orgId", "=", ctx.orgId)
            .whereExists("teamMembers", isTeamMember(ctx)),
        ),
      )
        .related("teamMembers", (q) =>
          withReadState(isActiveTeamMember(q))
            .related("member", (q) => q.related("user").one())
            .where("memberId", "!=", ctx.memberId)
            .where("joinedAt", "IS NOT", null)
            .orderBy("lastVisitedAt", "desc")
            .orderBy("joinedAt", "desc")
            .limit(THIS_CIRCLE_MEMBERS_LIMIT),
        )
        .related("bookmarks", (bookmark) =>
          bookmark.orderBy("position", "asc").orderBy("id", "asc"),
        )
        .one(),
  ),
};

export type CircleByIdResult = QueryResultType<typeof circleQueries.byId>;
export type CircleMembersResult = QueryResultType<typeof circleQueries.members>;
export type CircleMemberPageRow = QueryResultType<typeof circleQueries.memberPage>[number];
export type FindCircleBySlugResult = QueryResultType<typeof circleQueries.findBySlug>;
export type MeMemberResult = QueryResultType<typeof circleQueries.meMember>;
export type MyCirclesResult = QueryResultType<typeof circleQueries.myCircles>;
export type WaitingOnMeResult = QueryResultType<typeof circleQueries.waitingOnMe>;
export type MyUnreadMentionsResult = QueryResultType<typeof circleQueries.myUnreadMentions>;
export type RecentParticipantsResult = QueryResultType<typeof circleQueries.recentParticipants>;
export type ThisCircleResult = QueryResultType<typeof circleQueries.thisCircle>;
