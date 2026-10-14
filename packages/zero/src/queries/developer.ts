import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";

export const developerQueries = {
  apiKeys: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.apikey
      .where("userId", "=", ctx.userId)
      .where("deletedAt", "IS", null)
      .orderBy("createdAt", "desc"),
  ),
};
