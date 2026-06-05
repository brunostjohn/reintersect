import { Schema } from "effect";

export const TokenHashSchema = Schema.Struct({
  token: Schema.String,
  hash: Schema.String,
});

export const TokenSchema = Schema.Struct({
  token: Schema.String,
});

export const CachedTokensSchema = Schema.Struct({
  featurebase: TokenHashSchema,
  intercom: TokenHashSchema,
  meilisearch: TokenSchema,
});
