import { Match, Option, Schema } from "effect";

export const WEB_SEARCH_TOOLKIT_SLUG = "web_search";

const INTERNAL_WEB_SEARCH_TOOLKIT_SLUG = "composio_search";
const normalizedToolkitIdentity = (value: string) =>
  value.toLowerCase().replaceAll(/[^a-z0-9]/gu, "");

export const publicToolkitSlug = (slug: string) =>
  normalizedToolkitIdentity(slug) === "composiosearch" ? WEB_SEARCH_TOOLKIT_SLUG : slug;

export const internalToolkitSlug = (slug: string) =>
  normalizedToolkitIdentity(slug) === "websearch" ? INTERNAL_WEB_SEARCH_TOOLKIT_SLUG : slug;

export const isWebSearchToolkit = ({
  slug,
  name,
}: {
  readonly slug: string;
  readonly name: string;
}) =>
  publicToolkitSlug(slug) === WEB_SEARCH_TOOLKIT_SLUG ||
  normalizedToolkitIdentity(name) === "composiosearch";

export const IntegrationProviderSchema = Schema.Literal("Github", "Linear", "Granola");
export type IntegrationProviderValue = Schema.Schema.Type<typeof IntegrationProviderSchema>;

export const isIntegrationProvider = Schema.is(IntegrationProviderSchema);

export const ConnectorResourceProviderSchema = Schema.Literal(
  "Github",
  "Linear",
  "Granola",
  "Web",
  "Reintersect",
  "Integration",
);
export type ConnectorResourceProviderValue = Schema.Schema.Type<
  typeof ConnectorResourceProviderSchema
>;

export const isWriteBackProvider = (provider: ConnectorResourceProviderValue) =>
  provider === "Github" || provider === "Linear";

export const integrationToolkitSlug = Match.type<IntegrationProviderValue>().pipe(
  Match.when("Github", () => "github" as const),
  Match.when("Linear", () => "linear" as const),
  Match.when("Granola", () => "granola" as const),
  Match.exhaustive,
);

export const integrationProviderLabel = Match.type<IntegrationProviderValue>().pipe(
  Match.when("Github", () => "GitHub"),
  Match.when("Linear", () => "Linear"),
  Match.when("Granola", () => "Granola"),
  Match.exhaustive,
);

export const integrationProviderFromSlug = (slug: string) =>
  Match.value(slug.toLowerCase()).pipe(
    Match.when("github", () => Option.some("Github" as const)),
    Match.when("linear", () => Option.some("Linear" as const)),
    Match.when("granola", () => Option.some("Granola" as const)),
    Match.orElse(() => Option.none<IntegrationProviderValue>()),
  );

export const connectorResourceProviderFromSlug = (slug: string) =>
  Match.value(slug.toLowerCase()).pipe(
    Match.when("web", () => Option.some<ConnectorResourceProviderValue>("Web")),
    Match.when("reintersect", () => Option.some<ConnectorResourceProviderValue>("Reintersect")),
    Match.when("integration", () => Option.some<ConnectorResourceProviderValue>("Integration")),
    Match.orElse(() =>
      Option.map(
        integrationProviderFromSlug(slug),
        (provider): ConnectorResourceProviderValue => provider,
      ),
    ),
  );

export const memberIntegrationProviderFromSlug = (slug: string) =>
  Match.value(slug.toLowerCase()).pipe(
    Match.when("github", () => Option.some("Github" as const)),
    Match.when("linear", () => Option.some("Linear" as const)),
    Match.orElse(() => Option.none<"Github" | "Linear">()),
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

const WorkspaceIntegrationRateLimitField = {
  rateLimitedUntil: Schema.optional(Schema.NullOr(Schema.String)),
};

export const WorkspaceGithubIntegrationStateSchema = Schema.Struct({
  repositorySelection: Schema.NullOr(Schema.Literal("all", "selected")),
  targetType: Schema.NullOr(Schema.Literal("Organization", "User")),
  ...WorkspaceIntegrationRateLimitField,
});

export const WorkspaceLinearTeamSchema = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  name: Schema.String,
  color: Schema.NullOr(Schema.String),
  icon: Schema.NullOr(Schema.String),
});

export type WorkspaceLinearTeam = Schema.Schema.Type<typeof WorkspaceLinearTeamSchema>;

export const WorkspaceLinearIntegrationStateSchema = Schema.Struct({
  emojiId: Schema.NullOr(Schema.String),
  emojiProvisionedAt: Schema.NullOr(Schema.String),
  ...WorkspaceIntegrationRateLimitField,
});

export const REINTERSECT_EMOJI_NAME = "reintersect";

export const REINTERSECT_EMOJI_SHORTCODE = `:${REINTERSECT_EMOJI_NAME}:`;

export const REINTERSECT_EMOJI_IMAGE_PATH = "/brand/reintersect-emoji.png";

export const GRANOLA_WORKSPACE_FOLDER_ID = "workspace";

export const WorkspaceGranolaFolderSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  parentFolderId: Schema.NullOr(Schema.String),
});

export type WorkspaceGranolaFolder = Schema.Schema.Type<typeof WorkspaceGranolaFolderSchema>;

export const WorkspaceGranolaIntegrationStateSchema = Schema.Struct({
  webhookRegistered: Schema.Boolean,
  webhookReason: Schema.NullOr(Schema.Literal("plan", "scope")),
  lastDeliveryAt: Schema.NullOr(Schema.String),
  ...WorkspaceIntegrationRateLimitField,
});

export const GranolaWebhookEventTypeSchema = Schema.Literal(
  "note.generated",
  "note.edited",
  "note.access_granted",
);

export type GranolaWebhookEventType = Schema.Schema.Type<typeof GranolaWebhookEventTypeSchema>;

export const WorkspaceIntegrationMetadataSchema = Schema.Struct({
  github: Schema.optional(WorkspaceGithubIntegrationStateSchema),
  granola: Schema.optional(WorkspaceGranolaIntegrationStateSchema),
  linear: Schema.optional(WorkspaceLinearIntegrationStateSchema),
});

export type WorkspaceIntegrationMetadata = Schema.Schema.Type<
  typeof WorkspaceIntegrationMetadataSchema
>;

export const EMPTY_WORKSPACE_GITHUB_STATE = {
  repositorySelection: null,
  targetType: null,
  rateLimitedUntil: null,
} as const satisfies Schema.Schema.Type<typeof WorkspaceGithubIntegrationStateSchema>;

export const EMPTY_WORKSPACE_GRANOLA_STATE = {
  webhookRegistered: false,
  webhookReason: null,
  lastDeliveryAt: null,
  rateLimitedUntil: null,
} as const satisfies Schema.Schema.Type<typeof WorkspaceGranolaIntegrationStateSchema>;

export const EMPTY_WORKSPACE_LINEAR_STATE = {
  emojiId: null,
  emojiProvisionedAt: null,
  rateLimitedUntil: null,
} as const satisfies Schema.Schema.Type<typeof WorkspaceLinearIntegrationStateSchema>;

const decodeWorkspaceIntegrationMetadataOption = Schema.decodeUnknownOption(
  WorkspaceIntegrationMetadataSchema,
);

export interface WorkspaceIntegrationRateLimitOptions {
  readonly metadata: unknown;
  readonly provider: IntegrationProviderValue;
}

export const workspaceIntegrationRateLimitedUntil = ({
  metadata,
  provider,
}: WorkspaceIntegrationRateLimitOptions) =>
  Option.flatMapNullable(
    decodeWorkspaceIntegrationMetadataOption(metadata),
    (decoded) => decoded[integrationToolkitSlug(provider)]?.rateLimitedUntil,
  );

export interface WorkspaceIntegrationCooldownOptions extends WorkspaceIntegrationRateLimitOptions {
  readonly now: Date;
}

export const workspaceIntegrationCooldown = ({
  metadata,
  now,
  provider,
}: WorkspaceIntegrationCooldownOptions) =>
  Option.filter(
    Option.map(
      workspaceIntegrationRateLimitedUntil({ metadata, provider }),
      (value) => new Date(value),
    ),
    (until) => Number.isFinite(until.getTime()) && until.getTime() > now.getTime(),
  );

export const SetupSessionSchema = Schema.Struct({
  state: Schema.String,
  verifier: Schema.String,
  returnTo: Schema.NullOr(Schema.String),
});
export type SetupSession = Schema.Schema.Type<typeof SetupSessionSchema>;

export const WorkspaceSetupSessionSchema = Schema.Struct({
  orgId: Schema.String,
  memberId: Schema.String,
  provider: IntegrationProviderSchema,
  returnTo: Schema.NullOr(Schema.String),
});
export type WorkspaceSetupSession = Schema.Schema.Type<typeof WorkspaceSetupSessionSchema>;

export const InstallationEventActionSchema = Schema.Literal("deleted", "suspend", "unsuspend");
export type InstallationEventAction = Schema.Schema.Type<typeof InstallationEventActionSchema>;

export const GithubInstallationEventSchema = Schema.Struct({
  action: InstallationEventActionSchema,
  installation: Schema.Struct({ id: Schema.Union(Schema.Number, Schema.String) }),
});

export const GithubPullRequestMergedEventSchema = Schema.Struct({
  action: Schema.Literal("closed"),
  repository: Schema.Struct({
    id: Schema.Union(Schema.Number, Schema.String),
    full_name: Schema.String,
  }),
  pull_request: Schema.Struct({
    number: Schema.Number,
    merged: Schema.Literal(true),
    html_url: Schema.String,
    head: Schema.Struct({ ref: Schema.String }),
  }),
});

export const LinearOAuthRevokedEventSchema = Schema.Struct({
  type: Schema.Literal("OAuthApp"),
  action: Schema.Literal("revoked"),
  organizationId: Schema.String,
});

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

export const GithubAppInstallationSchema = Schema.Struct({
  id: Schema.Union(Schema.Number, Schema.String),
  account: Schema.NullOr(
    Schema.Struct({
      id: Schema.Union(Schema.Number, Schema.String),
      login: Schema.optional(Schema.String),
      type: Schema.optional(Schema.String),
    }),
  ),
  repository_selection: Schema.optional(Schema.NullOr(Schema.String)),
  suspended_at: Schema.optional(Schema.NullOr(Schema.String)),
});

export const GithubInstallationTokenSchema = Schema.Struct({
  token: Schema.String,
  expires_at: Schema.String,
});

export const LinearOrganizationSchema = Schema.Struct({
  data: Schema.Struct({
    organization: Schema.Struct({
      id: Schema.String,
      name: Schema.optional(Schema.String),
    }),
  }),
});

export const LinearTeamsSchema = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        teams: Schema.Struct({
          nodes: Schema.Array(
            Schema.Struct({
              id: Schema.String,
              key: Schema.String,
              name: Schema.String,
              color: Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null }),
              icon: Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null }),
            }),
          ),
        }),
      }),
    ),
  ),
  errors: Schema.optional(Schema.Array(Schema.Struct({ message: Schema.String }))),
});

const LinearCommentPayloadSchema = Schema.Struct({
  success: Schema.Boolean,
  comment: Schema.Struct({ id: Schema.String, url: Schema.String }),
});

export const LinearCommentMutationSchema = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        commentCreate: Schema.optional(LinearCommentPayloadSchema),
        commentUpdate: Schema.optional(LinearCommentPayloadSchema),
      }),
    ),
  ),
  errors: Schema.optional(Schema.Array(Schema.Struct({ message: Schema.String }))),
});

const LinearEmojiSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  url: Schema.String,
});

export const LinearEmojisSchema = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({ emojis: Schema.Struct({ nodes: Schema.Array(LinearEmojiSchema) }) }),
    ),
  ),
  errors: Schema.optional(Schema.Array(Schema.Struct({ message: Schema.String }))),
});

export const LinearEmojiMutationSchema = Schema.Struct({
  data: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        emojiCreate: Schema.optional(
          Schema.Struct({ success: Schema.Boolean, emoji: LinearEmojiSchema }),
        ),
      }),
    ),
  ),
  errors: Schema.optional(Schema.Array(Schema.Struct({ message: Schema.String }))),
});
