import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  hasAccess,
  hasAccessToTeam,
  visibleComment,
  visibleConnectorResource,
} from "#helpers/index";

export const CALL_DEBRIEF_SOURCES_MAX = 50;

export const callDebriefQueries = {
  debrief: defineQuery(Schema.Struct({ callId: Schema.String }), ({ args: { callId }, ctx }) =>
    builder.callDebrief
      .where("callId", "=", callId)
      .where("organizationId", "=", ctx.orgId)
      .whereExists("call", (call) =>
        call.where("id", "=", callId).whereExists("team", hasAccess(ctx)),
      )
      .one(),
  ),
  debriefSources: defineQuery(
    Schema.Struct({
      callId: Schema.String,
      teamId: Schema.String,
      memoryIds: Schema.Array(Schema.String).pipe(Schema.maxItems(CALL_DEBRIEF_SOURCES_MAX)),
    }),
    ({ args: { callId, teamId, memoryIds }, ctx }) =>
      builder.agentMemory
        .where("id", "IN", [...memoryIds])
        .where("organizationId", "=", ctx.orgId)
        .where("scopeKind", "=", "circle")
        .where("teamId", "=", teamId)
        .where("forgottenAt", "IS", null)
        .where("retiredAt", "IS", null)
        .where("retractedReason", "IS", null)
        .whereExists("team", hasAccessToTeam(ctx, teamId), { scalar: true })
        .related("provenance", (provenance) =>
          provenance
            .where("conversationId", "IS", null)
            .where(({ and, cmp, exists, or }) =>
              and(
                or(
                  and(cmp("postId", "IS", null), cmp("callId", "IS", null)),
                  exists("post", (post) => post.where("teamId", "=", teamId)),
                  exists("call", (call) => call.where("teamId", "=", teamId)),
                ),
                or(cmp("callId", "IS", null), cmp("callId", "!=", callId)),
              ),
            )
            .related("post", (post) => post.related("team").one())
            .related("reply", (reply) => visibleComment(ctx)(reply).one())
            .related("call", (call) =>
              call.related("post", (post) => post.related("team").one()).one(),
            )
            .related("connectorResource", (resource) =>
              visibleConnectorResource(ctx)(resource).one(),
            )
            .orderBy("observedAt", "desc")
            .orderBy("id", "desc")
            .one(),
        ),
  ),
};

export type CallDebriefResult = QueryResultType<typeof callDebriefQueries.debrief>;

export type CallDebriefSourcesResult = QueryResultType<typeof callDebriefQueries.debriefSources>;
