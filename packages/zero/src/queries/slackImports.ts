import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isAdminOrOwner, type WithMemberId, type WithOrgId } from "#helpers/index";

const administeredOrganization =
  (ctx: WithMemberId & WithOrgId) =>
  <T extends Query<"organization", LiveSchema>>(organization: T) =>
    organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isAdminOrOwner(ctx), { scalar: true });

const SLACK_IMPORT_HISTORY_LIMIT = 20;

export const slackImportQueries = {
  current: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.slackImport
      .where("organizationId", "=", ctx.orgId)
      .where("dismissedAt", "IS", null)
      .where("status", "!=", "cancelled")
      .whereExists("organization", administeredOrganization(ctx), { scalar: true })
      .related("groups", (group) =>
        group
          .orderBy("position", "asc")
          .related("channels", (channel) => channel.orderBy("name", "asc")),
      )
      .related("channels", (channel) => channel.orderBy("name", "asc"))
      .related("exportParts", (part) => part.orderBy("createdAt", "asc"))
      .related("sharedTeams", (team) => team.orderBy("slackTeamId", "asc"))
      .orderBy("createdAt", "desc")
      .one(),
  ),
  latest: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.slackImport
      .where("organizationId", "=", ctx.orgId)
      .whereExists("organization", administeredOrganization(ctx), { scalar: true })
      .related("groups", (group) =>
        group
          .orderBy("position", "asc")
          .related("channels", (channel) => channel.orderBy("name", "asc"))
          .related("team"),
      )
      .related("channels", (channel) => channel.orderBy("name", "asc"))
      .related("exportParts", (part) => part.orderBy("createdAt", "asc"))
      .orderBy("createdAt", "desc")
      .one(),
  ),
  history: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.slackImport
      .where("organizationId", "=", ctx.orgId)
      .whereExists("organization", administeredOrganization(ctx), { scalar: true })
      .related("groups", (group) =>
        group
          .where("confirmed", true)
          .where("teamId", "IS NOT", null)
          .orderBy("position", "asc")
          .related("team"),
      )
      .related("exportParts", (part) => part.orderBy("createdAt", "asc"))
      .orderBy("createdAt", "desc")
      .limit(SLACK_IMPORT_HISTORY_LIMIT),
  ),
  people: defineQuery(Schema.Struct({ importId: Schema.String }), ({ args: { importId }, ctx }) =>
    builder.slackImportPerson
      .where("importId", "=", importId)
      .where("isBot", "=", false)
      .where("isDeleted", "=", false)
      .whereExists(
        "import",
        (slackImport) =>
          slackImport
            .where("id", "=", importId)
            .where("organizationId", "=", ctx.orgId)
            .whereExists("organization", administeredOrganization(ctx), { scalar: true }),
        { scalar: true },
      )
      .related("contact")
      .related("matchedMember", (member) => member.related("user"))
      .orderBy("displayName", "asc"),
  ),
};

export type SlackImportCurrentResult = QueryResultType<typeof slackImportQueries.current>;
export type SlackImportLatestResult = QueryResultType<typeof slackImportQueries.latest>;
export type SlackImportHistoryResult = QueryResultType<typeof slackImportQueries.history>;
export type SlackImportPeopleResult = QueryResultType<typeof slackImportQueries.people>;
