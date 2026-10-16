import { Schema } from "effect";

const NumericDateSchema = Schema.Number.pipe(Schema.int(), Schema.nonNegative());
const ClaimSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(512));

export const GithubOidcHeaderSchema = Schema.parseJson(
  Schema.Struct({ alg: Schema.String, kid: Schema.String.pipe(Schema.minLength(1)) }),
);

export const GithubOidcClaimsSchema = Schema.parseJson(
  Schema.Struct({
    iss: Schema.String,
    aud: Schema.Union(Schema.String, Schema.Array(Schema.String)),
    exp: NumericDateSchema,
    iat: NumericDateSchema,
    nbf: Schema.optional(NumericDateSchema),
    repository: ClaimSchema,
    repository_id: Schema.String.pipe(Schema.pattern(/^\d{1,20}$/)),
    ref: ClaimSchema,
    sha: Schema.String.pipe(Schema.pattern(/^[0-9a-f]{40,64}$/)),
    event_name: ClaimSchema,
    environment: Schema.optional(ClaimSchema),
    base_ref: Schema.optional(Schema.String.pipe(Schema.maxLength(512))),
  }),
);
export type GithubOidcClaims = typeof GithubOidcClaimsSchema.Type;

export const GithubJwksSchema = Schema.Struct({ keys: Schema.Array(Schema.Unknown) });

export const GithubRsaJwkSchema = Schema.Struct({
  kty: Schema.Literal("RSA"),
  kid: Schema.String,
  n: Schema.String,
  e: Schema.String,
  alg: Schema.optional(Schema.Literal("RS256")),
});
export type GithubRsaJwk = typeof GithubRsaJwkSchema.Type;

const AppDeployGrantSchema = Schema.Struct({
  appId: Schema.String,
  workspaceId: Schema.String,
  repository: Schema.String,
  repositoryId: Schema.String,
  ref: Schema.String,
  sha: Schema.String,
  environment: Schema.NullOr(Schema.String),
  baseRef: Schema.NullOr(Schema.String),
  previewOnly: Schema.Boolean,
});
export type AppDeployGrant = typeof AppDeployGrantSchema.Type;

export const AppDeployGrantJson = Schema.parseJson(AppDeployGrantSchema);
