import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { isMember } from "#helpers/index";

export const customEmojiQueries = {
  workspace: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.customEmoji
      .where("organizationId", "=", ctx.orgId)
      .whereExists(
        "organization",
        (organization) =>
          organization
            .where("id", "=", ctx.orgId)
            .whereExists("members", isMember(ctx), { scalar: true }),
        { scalar: true },
      )
      .related("aliases", (alias) => alias.orderBy("createdAt", "asc"))
      .orderBy("createdAt", "asc"),
  ),
};

export type CustomEmojiWorkspaceResult = QueryResultType<typeof customEmojiQueries.workspace>;
export type CustomEmojiRow = CustomEmojiWorkspaceResult[number];
