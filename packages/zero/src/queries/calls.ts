import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { hasAccess, hasAccessToTeam } from "#helpers/index";

export const callQueries = {
  forPost: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
    ({ args: { postId, teamId }, ctx }) =>
      builder.call
        .where("postId", "=", postId)
        .where("status", "!=", "cancelled")
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .orderBy("createdAt", "desc")
        .related("participants", (q) => q.related("member", (m) => m.related("user").one()))
        .related("invites")
        .related("createdBy", (q) => q.related("user").one()),
  ),
  byId: defineQuery(Schema.Struct({ callId: Schema.String }), ({ args: { callId }, ctx }) =>
    builder.call
      .where("id", "=", callId)
      .whereExists("team", hasAccess(ctx))
      .related("participants", (q) => q.related("member", (m) => m.related("user").one()))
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
        .whereExists("team", hasAccess(ctx))
        .orderBy("scheduledFor", "asc")
        .related("post")
        .related("team")
        .related("participants", (q) => q.related("member", (m) => m.related("user").one()))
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
  forTeam: defineQuery(Schema.Struct({ teamId: Schema.String }), ({ args: { teamId }, ctx }) =>
    builder.call
      .where("teamId", "=", teamId)
      .where("status", "!=", "cancelled")
      .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true }),
  ),
};

export type CallForPostResult = QueryResultType<typeof callQueries.forPost>;
export type CallByIdResult = QueryResultType<typeof callQueries.byId>;
export type UpcomingCallsResult = QueryResultType<typeof callQueries.upcomingForMember>;
export type CallReferenceResult = QueryResultType<typeof callQueries.reference>;
