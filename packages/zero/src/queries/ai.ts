import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";

export const aiQueries = {
  modelProviderByType: defineQuery(
    Schema.Struct({
      provider: ModelProviderSchema,
    }),
    ({ args: { provider }, ctx }) =>
      builder.thirdPartyModelAuth
        .where("provider", "=", provider)
        .where("userId", "=", ctx.userId)
        .one(),
  ),
  modelProviders: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.thirdPartyModelAuth.where("userId", "=", ctx.userId),
  ),
};
