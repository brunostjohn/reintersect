import type { LiveSchema, Query, QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isAdminOrOwner, type WithMemberId, type WithOrgId } from "#helpers/index";

export const APP_VERSIONS_LIMIT = 20;

const administeredWorkspace =
  (ctx: WithMemberId & WithOrgId) =>
  <T extends Query<"organization", LiveSchema>>(organization: T) =>
    organization.where("id", "=", ctx.orgId).whereExists("members", isAdminOrOwner(ctx));

export const appQueries = {
  mine: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.app
      .where("organizationId", "=", ctx.orgId)
      .where("ownerMemberId", "=", ctx.memberId)
      .where("system", "=", false)
      .where("archivedAt", "IS", null)
      .orderBy("createdAt", "desc"),
  ),
  byId: defineQuery(Schema.Struct({ appId: Schema.String }), ({ args: { appId }, ctx }) =>
    builder.app
      .where("id", "=", appId)
      .where("organizationId", "=", ctx.orgId)
      .where("system", "=", false)
      .where(({ cmp, exists, or }) =>
        or(
          cmp("ownerMemberId", "=", ctx.memberId),
          exists("organization", administeredWorkspace(ctx)),
        ),
      )
      .related("versions", (version) => version.orderBy("number", "desc").limit(APP_VERSIONS_LIMIT))
      .related("domains", (domain) => domain.orderBy("domain", "asc"))
      .related("githubTrusts", (trust) => trust.orderBy("createdAt", "asc"))
      .related("sourceRepository", (repository) => repository.related("movedTo"))
      .related("installs", (install) =>
        install
          .where("organizationId", "=", ctx.orgId)
          .where("status", "!=", "Revoked")
          .related("member", (member) => member.related("user"))
          .orderBy("createdAt", "desc"),
      )
      .one(),
  ),
};

export type MyAppsResult = QueryResultType<typeof appQueries.mine>;
export type AppDetailResult = QueryResultType<typeof appQueries.byId>;
