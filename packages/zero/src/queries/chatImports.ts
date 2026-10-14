import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isAdminOrOwner, type WithMemberId, type WithOrgId } from "#helpers/index";

const administeredOrganization =
  (ctx: WithMemberId & WithOrgId) =>
  <TReturn, TPinned extends string = never>(
    organization: Query<"organization", LiveSchema, TReturn, TPinned>,
  ) =>
    organization
      .where("id", "=", ctx.orgId)
      .whereExists("members", isAdminOrOwner(ctx), { scalar: true });

const SLACK_IMPORT_HISTORY_LIMIT = 20;

const ANNOUNCE_CHANNEL_KINDS = ["text", "announcement"] as const;

export const chatImportQueries = {
  current: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.chatImport
      .where("organizationId", "=", ctx.orgId)
      .where("dismissedAt", "IS", null)
      .where("status", "!=", "cancelled")
      .whereExists("organization", administeredOrganization(ctx), { scalar: true })
      .related("groups", (group) =>
        group
          .orderBy("position", "asc")
          .related("channels", (channel) => channel.orderBy("name", "asc"))
          .related("team"),
      )
      .related("channels", (channel) => channel.orderBy("name", "asc"))
      .related("exportParts", (part) => part.orderBy("createdAt", "asc"))
      .related("sharedTeams", (team) => team.orderBy("sourceWorkspaceId", "asc"))
      .orderBy("createdAt", "desc")
      .one(),
  ),
  latest: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.chatImport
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
    builder.chatImport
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
    builder.chatImportPerson
      .where("importId", "=", importId)
      .where("isBot", "=", false)
      .where("isDeleted", "=", false)
      .whereExists(
        "import",
        (chatImport) =>
          chatImport
            .where("id", "=", importId)
            .where("organizationId", "=", ctx.orgId)
            .whereExists("organization", administeredOrganization(ctx), { scalar: true }),
        { scalar: true },
      )
      .related("contact")
      .related("matchedMember", (member) => member.related("user"))
      .related("suggestedMember", (member) => member.where("deactivated", false).related("user"))
      .orderBy("displayName", "asc"),
  ),
  discordChannelsForAnnounce: defineQuery(
    Schema.Struct({ importId: Schema.String }),
    ({ args: { importId }, ctx }) =>
      builder.chatImportChannel
        .where("importId", "=", importId)
        .where("kind", "IN", [...ANNOUNCE_CHANNEL_KINDS])
        .whereExists(
          "import",
          (chatImport) =>
            chatImport
              .where("id", "=", importId)
              .where("organizationId", "=", ctx.orgId)
              .where("provider", "=", "discord")
              .whereExists("organization", administeredOrganization(ctx), { scalar: true }),
          { scalar: true },
        )
        .orderBy("isGeneral", "desc")
        .orderBy("name", "asc"),
  ),
};

export type ChatImportCurrentResult = QueryResultType<typeof chatImportQueries.current>;
export type ChatImportLatestResult = QueryResultType<typeof chatImportQueries.latest>;
export type ChatImportHistoryResult = QueryResultType<typeof chatImportQueries.history>;
export type ChatImportPeopleResult = QueryResultType<typeof chatImportQueries.people>;
