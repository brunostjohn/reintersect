import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import type { WithMemberId, WithOrgId } from "#helpers/index";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess, hasAccessToTeam, withActorIdentity } from "#helpers/index";

export const CIRCLE_LIVE_CALLS_LIMIT = 20;

export const inDmCallPair =
  (ctx: WithMemberId & WithOrgId) =>
  <TReturn, TPinned extends string = never>(q: Query<"call", LiveSchema, TReturn, TPinned>) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .where(({ or, cmp }) =>
        or(cmp("dmMemberAId", "=", ctx.memberId), cmp("dmMemberBId", "=", ctx.memberId)),
      );

export const visibleCall =
  (ctx: WithMemberId & WithOrgId) =>
  <TReturn, TPinned extends string = never>(q: Query<"call", LiveSchema, TReturn, TPinned>) =>
    q.where(({ or, and, cmp, exists }) =>
      or(
        exists("team", hasAccess(ctx)),
        and(
          cmp("organizationId", "=", ctx.orgId),
          or(cmp("dmMemberAId", "=", ctx.memberId), cmp("dmMemberBId", "=", ctx.memberId)),
        ),
      ),
    );

export const sortedCallPair = (first: string, second: string) =>
  first < second
    ? { dmMemberAId: first, dmMemberBId: second }
    : { dmMemberAId: second, dmMemberBId: first };

const withParticipantPeople = <TReturn, TPinned extends string = never>(
  q: Query<"callParticipant", LiveSchema, TReturn, TPinned>,
) =>
  q
    .related("member", (member) => member.related("user").one())
    .related("actor", withActorIdentity)
    .related("person", (person) =>
      person.related("member", (member) => member.related("user").one()).one(),
    );

export const callQueries = {
  forPost: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
    ({ args: { postId, teamId }, ctx }) =>
      builder.call
        .where("postId", "=", postId)
        .where("status", "!=", "cancelled")
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .orderBy("createdAt", "desc")
        .related("participants", withParticipantPeople)
        .related("invites")
        .related("createdBy", (q) => q.related("user").one()),
  ),
  statesForPost: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
    ({ args: { postId, teamId }, ctx }) =>
      builder.call
        .where("postId", "=", postId)
        .where("status", "!=", "cancelled")
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .orderBy("createdAt", "desc"),
  ),
  byId: defineQuery(Schema.Struct({ callId: Schema.String }), ({ args: { callId }, ctx }) =>
    visibleCall(ctx)(builder.call.where("id", "=", callId))
      .related("participants", withParticipantPeople)
      .related("invites")
      .related("createdBy", (q) => q.related("user").one())
      .related("offRecordPeriods", (q) => q.orderBy("startedAt", "asc"))
      .one(),
  ),
  upcomingForMember: defineQuery(
    Schema.Struct({ nowMs: Schema.Number, untilMs: Schema.Number }),
    ({ args: { nowMs, untilMs }, ctx }) =>
      builder.call
        .where("organizationId", "=", ctx.orgId)
        .where(({ or, and, cmp }) =>
          or(
            cmp("status", "=", "live"),
            and(
              cmp("status", "=", "scheduled"),
              cmp("scheduledFor", ">=", nowMs),
              cmp("scheduledFor", "<=", untilMs),
            ),
          ),
        )
        .where(({ or, and, cmp, exists }) =>
          or(
            exists("team", hasAccess(ctx)),
            and(
              cmp("scheduledFor", "IS NOT", null),
              or(cmp("dmMemberAId", "=", ctx.memberId), cmp("dmMemberBId", "=", ctx.memberId)),
            ),
          ),
        )
        .orderBy("scheduledFor", "asc")
        .related("post")
        .related("team")
        .related("participants", withParticipantPeople)
        .related("invites"),
  ),
  reference: defineQuery(Schema.Struct({ callId: Schema.String }), ({ args: { callId }, ctx }) =>
    builder.call
      .where("id", "=", callId)
      .where("organizationId", "=", ctx.orgId)
      .whereExists("team", hasAccess(ctx))
      .related("post")
      .related("team")
      .one(),
  ),
  dmReference: defineQuery(Schema.Struct({ callId: Schema.String }), ({ args: { callId }, ctx }) =>
    inDmCallPair(ctx)(builder.call.where("id", "=", callId)).one(),
  ),
  ringingForMe: defineQuery(Schema.Struct({}), ({ ctx }) =>
    inDmCallPair(ctx)(builder.call)
      .where("createdById", "!=", ctx.memberId)
      .where("ringOutcome", "IS", null)
      .where("scheduledFor", "IS", null)
      .where("status", "IN", ["scheduled", "live"])
      .orderBy("createdAt", "desc")
      .related("createdBy", (q) => q.related("user").one()),
  ),
  dmOpen: defineQuery(
    Schema.Struct({ partnerMemberId: Schema.String }),
    ({ args: { partnerMemberId }, ctx }) => {
      const pair = sortedCallPair(ctx.memberId, partnerMemberId);

      return builder.call
        .where("organizationId", "=", ctx.orgId)
        .where("dmMemberAId", "=", pair.dmMemberAId)
        .where("dmMemberBId", "=", pair.dmMemberBId)
        .where("status", "IN", ["scheduled", "live"])
        .where(({ or, cmp }) => or(cmp("status", "=", "live"), cmp("scheduledFor", "IS", null)))
        .orderBy("createdAt", "desc")
        .related("participants", withParticipantPeople)
        .one();
    },
  ),
  forTeam: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    builder.call
      .where("teamId", "=", teamId)
      .where("status", "!=", "cancelled")
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
  ),
  liveForTeam: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    builder.call
      .where("teamId", "=", teamId)
      .where("status", "=", "live")
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
      .orderBy("startedAt", "desc")
      .limit(CIRCLE_LIVE_CALLS_LIMIT),
  ),
  mirrorsForPost: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
    ({ args: { postId, teamId }, ctx }) =>
      builder.connectCallMirror
        .where("postId", "=", postId)
        .where("status", "!=", "cancelled")
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .orderBy("createdAt", "desc")
        .related("createdByActor", withActorIdentity),
  ),
  mirrorsForTeam: defineQuery(
    Schema.Struct({ teamId: Schema.String }),
    ({ args: { teamId }, ctx }) =>
      builder.connectCallMirror
        .where("teamId", "=", teamId)
        .where("status", "!=", "cancelled")
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
  ),
  liveMirrorsForTeam: defineQuery(
    Schema.Struct({ teamId: Schema.String }),
    ({ args: { teamId }, ctx }) =>
      builder.connectCallMirror
        .where("teamId", "=", teamId)
        .where("status", "=", "live")
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .orderBy("startedAt", "desc")
        .limit(CIRCLE_LIVE_CALLS_LIMIT),
  ),
  mirrorById: defineQuery(
    Schema.Struct({ mirrorId: Schema.String }),
    ({ args: { mirrorId }, ctx }) =>
      builder.connectCallMirror
        .where("id", "=", mirrorId)
        .where("organizationId", "=", ctx.orgId)
        .whereExists("team", hasAccess(ctx))
        .related("createdByActor", withActorIdentity)
        .related("post")
        .related("team")
        .one(),
  ),
  mirrorReference: defineQuery(
    Schema.Struct({ mirrorId: Schema.String }),
    ({ args: { mirrorId }, ctx }) =>
      builder.connectCallMirror
        .where("id", "=", mirrorId)
        .where("organizationId", "=", ctx.orgId)
        .whereExists("team", hasAccess(ctx))
        .related("post")
        .related("team")
        .one(),
  ),
  upcomingMirrorsForMember: defineQuery(
    Schema.Struct({ nowMs: Schema.Number, untilMs: Schema.Number }),
    ({ args: { nowMs, untilMs }, ctx }) =>
      builder.connectCallMirror
        .where("organizationId", "=", ctx.orgId)
        .where(({ or, and, cmp }) =>
          or(
            cmp("status", "=", "live"),
            and(
              cmp("status", "=", "scheduled"),
              cmp("scheduledFor", ">=", nowMs),
              cmp("scheduledFor", "<=", untilMs),
            ),
          ),
        )
        .whereExists("team", hasAccess(ctx))
        .orderBy("scheduledFor", "asc")
        .related("post")
        .related("team"),
  ),
};

export type CallForPostResult = QueryResultType<typeof callQueries.forPost>;
export type CallByIdResult = QueryResultType<typeof callQueries.byId>;
export type RingingCallsResult = QueryResultType<typeof callQueries.ringingForMe>;
export type DmOpenCallResult = QueryResultType<typeof callQueries.dmOpen>;
export type UpcomingCallsResult = QueryResultType<typeof callQueries.upcomingForMember>;
export type CallReferenceResult = QueryResultType<typeof callQueries.reference>;
export type CallMirrorsForPostResult = QueryResultType<typeof callQueries.mirrorsForPost>;
export type CallMirrorByIdResult = QueryResultType<typeof callQueries.mirrorById>;
export type CallMirrorReferenceResult = QueryResultType<typeof callQueries.mirrorReference>;
export type UpcomingCallMirrorsResult = QueryResultType<
  typeof callQueries.upcomingMirrorsForMember
>;
