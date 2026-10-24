import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { activeWorkspace } from "#helpers/index";

export const appInstallQueries = {
  workspace: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.appInstall
      .where("organizationId", "=", ctx.orgId)
      .where("kind", "=", "Workspace")
      .where("status", "!=", "Revoked")
      .whereExists("organization", activeWorkspace(ctx), { scalar: true })
      .whereExists("app", (app) => app.where("system", "=", false))
      .related("app", (app) =>
        app.related("versions", (version) => version.where("status", "=", "Published").one()),
      )
      .related("version")
      .related("installedByMember", (member) => member.related("user"))
      .orderBy("createdAt", "desc"),
  ),
  mine: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.appInstall
      .where("organizationId", "=", ctx.orgId)
      .where("kind", "=", "DevMember")
      .where("memberId", "=", ctx.memberId)
      .where("status", "!=", "Revoked")
      .related("app")
      .related("version")
      .orderBy("createdAt", "desc"),
  ),
};

export type WorkspaceAppInstallsResult = QueryResultType<typeof appInstallQueries.workspace>;
export type MyAppInstallsResult = QueryResultType<typeof appInstallQueries.mine>;
