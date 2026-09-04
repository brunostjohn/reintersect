import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isAdminOrOwner } from "#helpers/index";

export const agentEnvironmentVariableQueries = {
  personal: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.agentEnvironmentVariable
      .where("memberId", "=", ctx.memberId)
      .orderBy("createdAt", "desc"),
  ),
  workspace: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.agentEnvironmentVariable
      .where("organizationId", "=", ctx.orgId)
      .whereExists(
        "organization",
        (organization) =>
          organization
            .where("id", "=", ctx.orgId)
            .whereExists("members", isAdminOrOwner(ctx), { scalar: true }),
        { scalar: true },
      )
      .orderBy("createdAt", "desc"),
  ),
};
