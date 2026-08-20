import { Match, Option, Schema } from "effect";

export const IntegrationProviderSchema = Schema.Literal("Github", "Linear");
export type IntegrationProviderValue = Schema.Schema.Type<typeof IntegrationProviderSchema>;

export const integrationToolkitSlug = Match.type<IntegrationProviderValue>().pipe(
  Match.when("Github", () => "github"),
  Match.when("Linear", () => "linear"),
  Match.exhaustive,
);

export const integrationProviderLabel = Match.type<IntegrationProviderValue>().pipe(
  Match.when("Github", () => "GitHub"),
  Match.when("Linear", () => "Linear"),
  Match.exhaustive,
);

export const integrationProviderFromSlug = (slug: string) =>
  Match.value(slug.toLowerCase()).pipe(
    Match.when("github", () => Option.some("Github" as const)),
    Match.when("linear", () => Option.some("Linear" as const)),
    Match.orElse(() => Option.none<IntegrationProviderValue>()),
  );

export const integrationLabelForSlug = (slug: string) =>
  Option.map(integrationProviderFromSlug(slug), integrationProviderLabel);

export const GithubInstallStatusSchema = Schema.Literal(
  "installed",
  "missing",
  "requested",
  "unknown",
);
export type GithubInstallStatus = Schema.Schema.Type<typeof GithubInstallStatusSchema>;

export const GithubInstallationStateSchema = Schema.Struct({
  installationIds: Schema.Array(Schema.String),
  requestedAt: Schema.NullOr(Schema.String),
});

export const IntegrationConnectionMetadataSchema = Schema.Struct({
  github: Schema.optional(GithubInstallationStateSchema),
});

const decodeIntegrationConnectionMetadataOption = Schema.decodeUnknownOption(
  IntegrationConnectionMetadataSchema,
);

export const readGithubInstallationState = (metadata: unknown) =>
  Option.flatMapNullable(
    decodeIntegrationConnectionMetadataOption(metadata),
    ({ github }) => github,
  );

const OAuthErrorSchema = Schema.Struct({
  error: Schema.String,
  error_description: Schema.optional(Schema.String),
});

export const GithubTokenResponseSchema = Schema.Union(
  OAuthErrorSchema,
  Schema.Struct({
    accessToken: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("access_token")),
    refreshToken: Schema.optional(Schema.String).pipe(Schema.fromKey("refresh_token")),
    expiresIn: Schema.optional(Schema.Number).pipe(Schema.fromKey("expires_in")),
    refreshTokenExpiresIn: Schema.optional(Schema.Number).pipe(
      Schema.fromKey("refresh_token_expires_in"),
    ),
    tokenType: Schema.optional(Schema.String).pipe(Schema.fromKey("token_type")),
  }),
);

export const LinearTokenResponseSchema = Schema.Union(
  OAuthErrorSchema,
  Schema.Struct({
    accessToken: Schema.String.pipe(Schema.propertySignature, Schema.fromKey("access_token")),
    refreshToken: Schema.optional(Schema.String).pipe(Schema.fromKey("refresh_token")),
    expiresIn: Schema.optional(Schema.Number).pipe(Schema.fromKey("expires_in")),
    scope: Schema.optional(Schema.Union(Schema.String, Schema.Array(Schema.String))),
    tokenType: Schema.optional(Schema.String).pipe(Schema.fromKey("token_type")),
  }),
);

export const isOAuthErrorResponse = Schema.is(OAuthErrorSchema);

export const GithubViewerSchema = Schema.Struct({
  id: Schema.Union(Schema.Number, Schema.String),
  login: Schema.String,
});

export const LinearViewerSchema = Schema.Struct({
  data: Schema.Struct({
    viewer: Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
      email: Schema.optional(Schema.String),
    }),
  }),
});

export const GithubInstallationsSchema = Schema.Struct({
  total_count: Schema.Number,
  installations: Schema.Array(Schema.Struct({ id: Schema.Union(Schema.Number, Schema.String) })),
});
