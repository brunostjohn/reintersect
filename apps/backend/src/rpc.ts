import { Rpc, RpcGroup, RpcSerialization, RpcServer } from "@effect/rpc";
import { MemoryKindSchema } from "@reintersect/agent-memory/schema";
import {
  GenericError,
  MeilisearchError,
  ModelOauthError,
  NotFoundError,
  PosthogError,
  RedisError,
  ResendError,
  S3Error,
  SlackAnnouncementTooLongError,
  SlackApiError,
  SlackExportPartLimitError,
  SlackExportPartTooLargeError,
  SlackExportUploadMissingError,
  SlackImportDisabledError,
  SlackImportNotFoundError,
  SlackImportStateError,
  SlackImportWorkspaceMismatchError,
  SlackOAuthHandoffInvalidError,
  SlackRateLimitedError,
  SlackTokenInvalidError,
  StripeError,
} from "@reintersect/effect/errors";
import {
  ActivityStateSchema,
  ActivityStreamEventSchema,
  AgentEnvironmentAuthenticationError,
  AgentEnvironmentDecryptionError,
  AgentEnvironmentEncryptionConfigurationError,
  AgentEnvironmentEncryptionError,
  AgentEnvironmentVariableDuplicateError,
  AgentEnvironmentVariableLimitError,
  AgentEnvironmentVariableNotFoundError,
  AgentEnvironmentVariableStoreError,
  CompletedOauthSchema,
  Cuid2Schema,
  DeviceAuthProgressSchema,
  ExternalReferenceDetails,
  ExternalReferenceError,
  ExternalReferenceTarget,
  GithubSearchFilter,
  GithubSearchQuery,
  GithubSearchResults,
  LinearIssueSearchCursor,
  LinearIssueSearchFilter,
  LinearIssueSearchQuery,
  LinearIssueSearchResults,
  ModelDetails,
  ModelProviderSchema,
  NotificationStreamEventSchema,
  ReintersectCallReferenceDetails,
  SetupFlowKindSchema,
  SetupFlowSchema,
  TypingScopeSchema,
  WorkspaceGranolaFolderSchema,
  WorkspaceLinearTeamSchema,
} from "@reintersect/effect/schema";
import { RecentActivityEntry } from "@reintersect/effect/services/recentActivity";
import { CodingRepositorySummarySchema } from "@reintersect/effect/types";
import { Layer, Schema } from "effect";
import { ConnectRPC } from "#connect/rpc";
import {
  BetterAuthError,
  ConnectionError,
  DbError,
  HashError,
  IntegrationError,
  InviteError,
  ModelError,
  PushEndpointUnsupportedError,
  UnauthorizedError,
} from "#errors/index";
import { AuthRpcMiddleware, OrgRpcMiddleware, PaidRpcMiddleware } from "#middleware/definitions";
import {
  BeginConnectionPayloadSchema,
  BeginIntegrationPayloadSchema,
  BegunIntegrationSchema,
  ConnectionSchema,
  ConnectionStatusSchema,
  IntegrationProviderSchema,
  InviteSchema,
  McpConnectionSchema,
  SubscriptionSchema,
  ToolkitDetailsSchema,
  ToolkitSummarySchema,
  ToolMetaSchema,
  WorkspaceCodingMemorySchema,
  WorkspaceLinearEmojiSchema,
} from "#schema/index";
import {
  DomainAlreadyClaimed,
  DomainJoinUnavailable,
  DomainMismatch,
  DomainNotClaimable,
  NotWorkspaceOwner,
} from "#workspaceDomains/errors";

export * from "#connect/rpc";

export class McpRPC extends RpcGroup.make(
  Rpc.make("SetMcpWorkspaceSelection", {
    payload: {
      clientId: Schema.String,
      organizationId: Schema.String,
    },
    success: Schema.Struct({
      organizationId: Schema.String,
    }),
    error: Schema.Union(DbError, UnauthorizedError),
  }).middleware(AuthRpcMiddleware),
  Rpc.make("GetMcpClientInfo", {
    payload: {
      clientId: Schema.String,
    },
    success: Schema.Struct({
      name: Schema.String,
      icon: Schema.NullOr(Schema.String),
    }),
    error: Schema.Union(DbError, NotFoundError),
  }).middleware(AuthRpcMiddleware),
  Rpc.make("ListMcpConnections", {
    success: Schema.Array(McpConnectionSchema),
    error: DbError,
  }).middleware(AuthRpcMiddleware),
  Rpc.make("DisconnectMcpClient", {
    payload: {
      clientId: Schema.String,
    },
    success: Schema.Void,
    error: Schema.Union(DbError, NotFoundError),
  }).middleware(AuthRpcMiddleware),
) {}

export class WorkspaceRPC extends RpcGroup.make(
  Rpc.make("WorkspaceCheckInvite", {
    payload: {
      id: Schema.String,
    },
    success: Schema.Struct({
      matches: Schema.Boolean,
    }),
    error: DbError,
  }).middleware(AuthRpcMiddleware),
  Rpc.make("WorkspaceGetInvite", {
    payload: {
      id: Schema.String,
    },
    success: InviteSchema,
    error: Schema.Union(DbError, InviteError),
  }).middleware(AuthRpcMiddleware),
) {}

export class InviteRPC extends RpcGroup.make(
  Rpc.make("AcceptInvite", {
    payload: {
      id: Schema.String,
    },
    error: Schema.Union(
      DbError,
      InviteError,
      BetterAuthError,
      UnauthorizedError,
      StripeError,
      PosthogError,
      MeilisearchError,
    ),
    success: Schema.Struct({
      invitation: Schema.Struct({
        memberId: Schema.String,
        reactivate: Schema.Boolean,
        organizationId: Schema.String,
        id: Schema.String,
      }),
      landingPath: Schema.NullOr(Schema.String),
    }),
  }),
) {}

export class MemberRPC extends RpcGroup.make(
  Rpc.make("GetAllTokens", {
    success: Schema.Struct({
      intercom: Schema.Struct({
        token: Schema.String,
        hash: Schema.String,
      }),
      featurebase: Schema.Struct({
        token: Schema.String,
        hash: Schema.String,
      }),
      meilisearch: Schema.Struct({
        token: Schema.String,
      }),
      subscriptions: Schema.Array(SubscriptionSchema),
      activeSubscription: Schema.optional(SubscriptionSchema),
    }),
    error: Schema.Union(
      GenericError,
      HashError,
      BetterAuthError,
      S3Error,
      DbError,
      MeilisearchError,
    ),
  }).middleware(OrgRpcMiddleware),
  Rpc.make("GetIntercomJWT", {
    success: Schema.Struct({
      token: Schema.String,
      hash: Schema.String,
    }),
    error: Schema.Union(GenericError, HashError),
  }).middleware(OrgRpcMiddleware),
  Rpc.make("GetFeaturebaseJWT", {
    success: Schema.Struct({
      token: Schema.String,
      hash: Schema.String,
    }),
    error: Schema.Union(GenericError, HashError, BetterAuthError, S3Error, DbError),
  }).middleware(OrgRpcMiddleware),
  Rpc.make("GetMeilisearchJWT", {
    success: Schema.Struct({
      token: Schema.String,
    }),
    error: Schema.Union(DbError, GenericError, MeilisearchError),
  }).middleware(OrgRpcMiddleware),
  Rpc.make("InviteMember", {
    payload: {
      email: Schema.String,
      role: Schema.Union(Schema.Literal("admin"), Schema.Literal("member")),
      landingPath: Schema.optional(Schema.String),
      teamId: Schema.optional(Schema.String),
    },
    success: Schema.Struct({
      inviterId: Schema.String,
      id: Schema.String,
      organizationId: Schema.String,
      role: Schema.Union(
        Schema.Literal("admin"),
        Schema.Literal("member"),
        Schema.Literal("owner"),
      ),
    }),
    error: Schema.Union(
      DbError,
      GenericError,
      BetterAuthError,
      UnauthorizedError,
      PosthogError,
      RedisError,
      ResendError,
    ),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("BulkInviteMembers", {
    payload: {
      emails: Schema.Array(Schema.String).pipe(Schema.maxItems(50)),
      landingPath: Schema.optional(Schema.String),
      teamId: Schema.optional(Schema.String),
    },
    success: Schema.Struct({
      failures: Schema.Array(
        Schema.Struct({
          email: Schema.String,
          reason: Schema.String,
        }),
      ),
      invitations: Schema.Array(
        Schema.Struct({
          id: Schema.String,
          email: Schema.String,
        }),
      ),
    }),
    error: Schema.Union(DbError, GenericError, BetterAuthError, UnauthorizedError, PosthogError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("CancelInvitation", {
    payload: {
      invitationId: Schema.String,
    },
    success: Schema.Struct({
      id: Schema.String,
    }),
    error: Schema.Union(DbError, BetterAuthError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("ResendInvitation", {
    payload: {
      invitationId: Schema.String,
    },
    success: Schema.Struct({
      id: Schema.String,
    }),
    error: Schema.Union(DbError, BetterAuthError, UnauthorizedError, GenericError),
  }).middleware(PaidRpcMiddleware),
) {}

export class OrganisationRPC extends RpcGroup.make(
  Rpc.make("GetOrganisations", {
    error: Schema.Union(DbError, GenericError, S3Error),
    success: Schema.Array(
      Schema.Struct({
        active: Schema.Boolean,
        id: Schema.String,
        name: Schema.String,
        slug: Schema.Union(Schema.String, Schema.Null),
        createdAt: Schema.Date,
        updatedAt: Schema.Date,
        stripeCustomerId: Schema.Union(Schema.String, Schema.Null),
        emailDomain: Schema.Union(Schema.String, Schema.Null),
        letUsersJoinByDomain: Schema.Boolean,
        metadata: Schema.Union(Schema.String, Schema.Null),
        logoUrl: Schema.String,
      }),
    ),
  }),
).middleware(OrgRpcMiddleware) {}

export class NotificationsRPC extends RpcGroup.make(
  Rpc.make("ListenNotifications", {
    error: Schema.Union(RedisError, GenericError),
    stream: true,
    success: NotificationStreamEventSchema,
  }).middleware(OrgRpcMiddleware),
) {}

export class RealtimeActivityRPC extends RpcGroup.make(
  Rpc.make("ListenActivity", {
    payload: ActivityStateSchema,
    error: Schema.Union(RedisError, DbError, GenericError),
    stream: true,
    success: ActivityStreamEventSchema,
  }),
  Rpc.make("SetActivityState", {
    payload: ActivityStateSchema,
    success: Schema.Void,
    error: Schema.Union(RedisError, DbError, GenericError),
  }),
  Rpc.make("PulseTyping", {
    payload: {
      scope: TypingScopeSchema,
    },
    success: Schema.Void,
    error: Schema.Union(RedisError, DbError, GenericError),
  }),
  Rpc.make("StopTyping", {
    payload: {
      scope: TypingScopeSchema,
    },
    success: Schema.Void,
    error: Schema.Union(RedisError, DbError, GenericError),
  }),
).middleware(OrgRpcMiddleware) {}

export class PushRPC extends RpcGroup.make(
  Rpc.make("MarkPushNotificationRead", {
    payload: {
      id: Schema.String,
    },
    success: Schema.Struct({
      markedRead: Schema.Literal(true),
    }),
    error: DbError,
  }),
  Rpc.make("ReconcilePushNotifications", {
    payload: {
      ids: Schema.Array(Schema.String),
    },
    success: Schema.Struct({
      activeIds: Schema.Array(Schema.String),
    }),
    error: DbError,
  }),
  Rpc.make("RegisterWebPushSubscription", {
    payload: {
      endpoint: Schema.String,
      expirationTime: Schema.optional(Schema.NullOr(Schema.Number)),
      keys: Schema.Struct({
        p256dh: Schema.String,
        auth: Schema.String,
      }),
    },
    success: Schema.Struct({
      registered: Schema.Boolean,
    }),
    error: Schema.Union(DbError, PushEndpointUnsupportedError),
  }),
  Rpc.make("UnregisterWebPushSubscription", {
    payload: {
      endpoint: Schema.String,
    },
    success: Schema.Struct({
      registered: Schema.Boolean,
    }),
    error: DbError,
  }),
).middleware(AuthRpcMiddleware) {}
export class ModelRPC extends RpcGroup.make(
  Rpc.make("BeginOauth", {
    payload: {
      provider: ModelProviderSchema,
      preferredFlow: Schema.optional(SetupFlowKindSchema),
    },
    success: Schema.Struct({
      flow: SetupFlowSchema,
    }),
    error: ModelOauthError,
  }),
  Rpc.make("PollDeviceAuth", {
    payload: {
      provider: ModelProviderSchema,
    },
    success: DeviceAuthProgressSchema,
    error: ModelOauthError,
  }),
  Rpc.make("CompleteOauth", {
    payload: {
      provider: ModelProviderSchema,
      grant: Schema.String,
    },
    success: CompletedOauthSchema,
    error: ModelOauthError,
  }),
  Rpc.make("RefreshAccountUsage", {
    payload: Schema.Struct({}),
    success: Schema.Struct({ refreshed: Schema.Number }),
    error: GenericError,
  }),
  Rpc.make("GetToolMetas", {
    payload: {
      toolIds: Schema.Array(Schema.String),
    },
    success: Schema.Array(ToolMetaSchema),
    error: Schema.Union(DbError, GenericError, RedisError, ModelError),
  }),
  Rpc.make("GetAvailableModels", {
    payload: Schema.UndefinedOr(Schema.Struct({ refresh: Schema.optional(Schema.Boolean) })),
    success: Schema.Struct({
      models: Schema.Array(ModelDetails),
      availableVendors: Schema.Record({ key: ModelProviderSchema, value: Schema.Boolean }),
    }),
    error: Schema.Union(DbError, GenericError, RedisError, ModelError),
  }),
).middleware(PaidRpcMiddleware) {}

export class ConnectionsRPC extends RpcGroup.make(
  Rpc.make("ListConnections", {
    success: Schema.Array(ConnectionSchema),
    error: ConnectionError,
  }),
  Rpc.make("ListAvailableToolkits", {
    payload: {
      search: Schema.optional(Schema.String),
      cursor: Schema.optional(Schema.String),
      limit: Schema.optional(Schema.Number),
    },
    success: Schema.Struct({
      items: Schema.Array(ToolkitSummarySchema),
      nextCursor: Schema.NullOr(Schema.String),
    }),
    error: ConnectionError,
  }),
  Rpc.make("BeginConnection", {
    payload: BeginConnectionPayloadSchema,
    success: Schema.Struct({
      connectedAccountId: Schema.NullOr(Schema.String),
      redirectUrl: Schema.NullOr(Schema.String),
      status: ConnectionStatusSchema,
      ownedProvider: Schema.NullOr(IntegrationProviderSchema),
    }),
    error: Schema.Union(ConnectionError, IntegrationError, UnauthorizedError),
  }),
  Rpc.make("PollConnection", {
    payload: {
      connectedAccountId: Schema.String,
    },
    success: Schema.Struct({
      status: ConnectionStatusSchema,
    }),
    error: Schema.Union(ConnectionError, UnauthorizedError),
  }),
  Rpc.make("GetToolkit", {
    payload: {
      slug: Schema.String,
    },
    success: ToolkitDetailsSchema,
    error: ConnectionError,
  }),
  Rpc.make("WatchConnection", {
    payload: {
      chatId: Schema.String,
      messageId: Schema.String,
      toolCallId: Schema.String,
      connectedAccountId: Schema.String,
      toolkitSlug: Schema.String,
    },
    success: Schema.Struct({
      watchId: Schema.String,
    }),
    error: Schema.Union(ConnectionError, UnauthorizedError),
  }),
  Rpc.make("StopConnectionWatch", {
    payload: {
      watchId: Schema.String,
    },
    success: Schema.Struct({
      stopped: Schema.Literal(true),
    }),
    error: Schema.Union(ConnectionError, UnauthorizedError),
  }),
  Rpc.make("RemoveConnection", {
    payload: {
      connectedAccountId: Schema.String,
    },
    success: Schema.Struct({
      removed: Schema.Literal(true),
    }),
    error: Schema.Union(ConnectionError, IntegrationError, UnauthorizedError),
  }),
).middleware(PaidRpcMiddleware) {}

const RepositoryMemoryCardSchema = Schema.Struct({
  enabled: Schema.Boolean,
  narrative: Schema.NullOr(Schema.String),
  facts: Schema.Array(
    Schema.Struct({
      memoryId: Schema.String,
      text: Schema.String,
      kind: MemoryKindSchema,
      recordedOn: Schema.Number,
      permalink: Schema.NullOr(Schema.String),
    }),
  ),
  lastChange: Schema.NullOr(
    Schema.Struct({
      text: Schema.String,
      permalink: Schema.NullOr(Schema.String),
    }),
  ),
});

export class AgentsRPC extends RpcGroup.make(
  Rpc.make("ListRecentActivity", {
    success: Schema.Struct({
      now: Schema.Number,
      entries: Schema.Array(RecentActivityEntry),
    }),
    error: RedisError,
  }),
  Rpc.make("ListCodingRepositories", {
    success: Schema.Struct({
      enabled: Schema.Boolean,
      connected: Schema.Boolean,
      repositories: Schema.Array(CodingRepositorySummarySchema),
    }),
    error: GenericError,
  }),
  Rpc.make("RepositoryMemoryCard", {
    payload: {
      repositoryId: Schema.String,
    },
    success: RepositoryMemoryCardSchema,
    error: Schema.Union(UnauthorizedError, GenericError),
  }),
  Rpc.make("WorkspaceCodingMemory", {
    success: WorkspaceCodingMemorySchema,
    error: GenericError,
  }),
).middleware(PaidRpcMiddleware) {}

export class IntegrationsRPC extends RpcGroup.make(
  Rpc.make("SearchLinearIssues", {
    payload: Schema.Struct({
      query: LinearIssueSearchQuery,
      filter: LinearIssueSearchFilter,
      cursor: Schema.optional(LinearIssueSearchCursor),
    }),
    success: LinearIssueSearchResults,
    error: ExternalReferenceError,
  }).middleware(OrgRpcMiddleware),
  Rpc.make("SearchGithub", {
    payload: Schema.Struct({
      query: GithubSearchQuery,
      filter: GithubSearchFilter,
    }),
    success: GithubSearchResults,
    error: ExternalReferenceError,
  }).middleware(OrgRpcMiddleware),
  Rpc.make("ResolveExternalReference", {
    payload: Schema.Struct({
      target: ExternalReferenceTarget,
    }),
    success: ExternalReferenceDetails,
    error: ExternalReferenceError,
  }).middleware(OrgRpcMiddleware),
  Rpc.make("ResolveCallShareLink", {
    payload: Schema.Struct({
      url: Schema.String.pipe(Schema.maxLength(2048)),
    }),
    success: Schema.Struct({
      details: ReintersectCallReferenceDetails,
      timelineOriginMs: Schema.NullOr(Schema.Number),
    }),
    error: ExternalReferenceError,
  }).middleware(OrgRpcMiddleware),
  Rpc.make("RefreshExternalReference", {
    payload: Schema.Struct({
      target: ExternalReferenceTarget,
    }),
    success: Schema.Struct({
      status: Schema.Literal("scheduled", "fresh", "cooling", "resolved"),
      syncedAt: Schema.NullOr(Schema.Date),
      retryAt: Schema.NullOr(Schema.Date),
    }),
    error: ExternalReferenceError,
  }).middleware(OrgRpcMiddleware),
  Rpc.make("BeginWorkspaceIntegration", {
    payload: BeginIntegrationPayloadSchema,
    success: BegunIntegrationSchema,
    error: Schema.Union(IntegrationError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("ListWorkspaceGithubRepositories", {
    success: Schema.Struct({
      repositories: Schema.Array(
        Schema.Struct({
          id: Schema.Number,
          fullName: Schema.String,
          defaultBranch: Schema.String,
          private: Schema.Boolean,
        }),
      ),
    }),
    error: Schema.Union(IntegrationError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("ListWorkspaceLinearTeams", {
    success: Schema.Struct({ teams: Schema.Array(WorkspaceLinearTeamSchema) }),
    error: Schema.Union(IntegrationError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("ReadWorkspaceLinearEmoji", {
    success: WorkspaceLinearEmojiSchema,
    error: Schema.Union(IntegrationError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("ProvisionWorkspaceLinearEmoji", {
    success: WorkspaceLinearEmojiSchema,
    error: Schema.Union(IntegrationError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("ConnectGranolaWorkspace", {
    payload: { apiKey: Schema.Redacted(Schema.String) },
    success: Schema.Struct({ integrationId: Schema.String }),
    error: Schema.Union(IntegrationError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("ListGranolaFolders", {
    success: Schema.Struct({
      folders: Schema.Array(WorkspaceGranolaFolderSchema),
      cached: Schema.Boolean,
    }),
    error: Schema.Union(IntegrationError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
  Rpc.make("RegisterGranolaWebhook", {
    success: Schema.Struct({
      registered: Schema.Boolean,
      reason: Schema.optional(Schema.Literal("plan", "scope")),
    }),
    error: Schema.Union(IntegrationError, UnauthorizedError),
  }).middleware(PaidRpcMiddleware),
) {}

const AgentEnvironmentVariableKeySchema = Schema.String.pipe(
  Schema.maxLength(128),
  Schema.pattern(/^[A-Za-z_][A-Za-z0-9_]*$/),
);
const AgentEnvironmentVariableValueSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(32 * 1024),
  Schema.filter((value) => !value.includes("\0"), {
    message: () => "Environment variable values cannot contain NUL bytes.",
  }),
);
const AgentEnvironmentVariableScopeSchema = Schema.Union(
  Schema.Literal("personal"),
  Schema.Literal("workspace"),
);
const AgentEnvironmentVariableSuccessSchema = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  memberId: Schema.NullOr(Schema.String),
  organizationId: Schema.NullOr(Schema.String),
});
const AgentEnvironmentVariableErrorSchema = Schema.Union(
  AgentEnvironmentAuthenticationError,
  AgentEnvironmentDecryptionError,
  AgentEnvironmentEncryptionError,
  AgentEnvironmentEncryptionConfigurationError,
  AgentEnvironmentVariableDuplicateError,
  AgentEnvironmentVariableLimitError,
  AgentEnvironmentVariableNotFoundError,
  AgentEnvironmentVariableStoreError,
  UnauthorizedError,
);

export class AgentEnvironmentVariablesRPC extends RpcGroup.make(
  Rpc.make("CreateAgentEnvironmentVariable", {
    payload: {
      scope: AgentEnvironmentVariableScopeSchema,
      key: AgentEnvironmentVariableKeySchema,
      value: AgentEnvironmentVariableValueSchema,
    },
    success: AgentEnvironmentVariableSuccessSchema,
    error: AgentEnvironmentVariableErrorSchema,
  }),
  Rpc.make("UpdateAgentEnvironmentVariable", {
    payload: {
      id: Schema.String,
      key: AgentEnvironmentVariableKeySchema,
      replacementValue: Schema.optional(AgentEnvironmentVariableValueSchema),
    },
    success: AgentEnvironmentVariableSuccessSchema,
    error: AgentEnvironmentVariableErrorSchema,
  }),
  Rpc.make("DeleteAgentEnvironmentVariable", {
    payload: { id: Schema.String },
    success: Schema.Void,
    error: AgentEnvironmentVariableErrorSchema,
  }),
).middleware(OrgRpcMiddleware) {}

export class WorkspaceDomainRPC extends RpcGroup.make(
  Rpc.make("PreviewWorkspaceDomain", {
    payload: {
      domain: Schema.String,
    },
    success: Schema.Struct({
      domain: Schema.String,
      claimable: Schema.Boolean,
      reason: Schema.NullOr(Schema.Literal("invalid", "public", "mismatch", "claimed")),
    }),
    error: Schema.Union(NotWorkspaceOwner, DbError),
  }),
  Rpc.make("ClaimWorkspaceDomain", {
    payload: {
      domain: Schema.String,
      autoJoin: Schema.Boolean,
    },
    success: Schema.Struct({
      domain: Schema.String,
    }),
    error: Schema.Union(
      DomainNotClaimable,
      DomainMismatch,
      DomainAlreadyClaimed,
      NotWorkspaceOwner,
      DbError,
    ),
  }),
  Rpc.make("ReleaseWorkspaceDomain", {
    success: Schema.Struct({
      domain: Schema.NullOr(Schema.String),
    }),
    error: Schema.Union(NotWorkspaceOwner, DbError),
  }),
  Rpc.make("SetWorkspaceDomainAutoJoin", {
    payload: {
      enabled: Schema.Boolean,
    },
    success: Schema.Struct({
      domain: Schema.String,
      enabled: Schema.Boolean,
    }),
    error: Schema.Union(DomainNotClaimable, NotWorkspaceOwner, DbError),
  }),
).middleware(OrgRpcMiddleware) {}

export class DomainJoinRPC extends RpcGroup.make(
  Rpc.make("AcceptDomainJoinOffer", {
    payload: {
      organizationId: Schema.String,
    },
    success: Schema.Struct({
      organizationId: Schema.String,
      memberId: Schema.String,
    }),
    error: Schema.Union(
      DomainJoinUnavailable,
      UnauthorizedError,
      BetterAuthError,
      DbError,
      InviteError,
    ),
  }),
  Rpc.make("DismissDomainJoinOffer", {
    payload: {
      organizationId: Schema.String,
    },
    success: Schema.Struct({
      dismissed: Schema.Literal(true),
    }),
    error: Schema.Union(UnauthorizedError, DbError),
  }),
  Rpc.make("RestoreDomainJoinOffer", {
    payload: {
      organizationId: Schema.String,
    },
    success: Schema.Struct({
      restored: Schema.Literal(true),
    }),
    error: Schema.Union(UnauthorizedError, DbError),
  }),
).middleware(AuthRpcMiddleware) {}

const SlackImportIdSchema = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64));

export const SlackImportSourceSchema = Schema.Literal("oauth", "export");

export const SlackExportPartStatusSchema = Schema.Literal(
  "reserved",
  "uploaded",
  "inspecting",
  "inspected",
  "importing",
  "imported",
  "failed",
);

export const SlackAnnouncementOutcomeSchema = Schema.Literal(
  "posted",
  "not_in_channel",
  "is_archived",
  "restricted",
  "failed",
);

export const BeginSlackImportPayload = Schema.Struct({
  source: SlackImportSourceSchema,
  returnTo: Schema.optional(Schema.String.pipe(Schema.maxLength(2048))),
});

export const BeginSlackImportSuccess = Schema.Struct({
  importId: Schema.String,
  authorizeUrl: Schema.NullOr(Schema.String),
});

export const CompleteSlackOAuthPayload = Schema.Struct({
  handoff: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(128)),
});

export const SlackImportIdPayload = Schema.Struct({ importId: SlackImportIdSchema });

export const SlackImportIdSuccess = Schema.Struct({ importId: Schema.String });

export const ReserveSlackExportPartPayload = Schema.Struct({
  importId: SlackImportIdSchema,
  fileName: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(255)),
  sizeBytes: Schema.Number.pipe(Schema.int(), Schema.positive()),
  partId: Schema.optional(Cuid2Schema),
});

export const ReserveSlackExportPartSuccess = Schema.Struct({
  partId: Schema.String,
  uploadUrl: Schema.String,
  expiresAt: Schema.Date,
});

export const CompleteSlackExportPartPayload = Schema.Struct({
  partId: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(64)),
});

export const CompleteSlackExportPartSuccess = Schema.Struct({
  partId: Schema.String,
  status: SlackExportPartStatusSchema,
});

export const InviteSlackPeoplePayload = Schema.Struct({
  importId: SlackImportIdSchema,
  personIds: Schema.Array(Schema.String).pipe(Schema.maxItems(500)),
});

export const InviteSlackPeopleSuccess = Schema.Struct({
  invited: Schema.Number,
  alreadyMembers: Schema.Number,
  failures: Schema.Array(Schema.Struct({ personId: Schema.String, reason: Schema.String })),
});

const SLACK_IMPORT_PARTNER_CHANNELS_MAX = 200;

const SlackImportPartnerChannelIdsSchema = Schema.Array(Schema.String).pipe(
  Schema.maxItems(SLACK_IMPORT_PARTNER_CHANNELS_MAX),
);

export const ConfirmSlackImportPartnersPayload = Schema.Struct({
  importId: SlackImportIdSchema,
  connectChannelIds: SlackImportPartnerChannelIdsSchema,
});

export const ConfirmSlackImportPartnersSuccess = Schema.Struct({ connected: Schema.Number });

export const AnnounceSlackImportPayload = Schema.Struct({
  importId: SlackImportIdSchema,
  channelIds: Schema.Array(Schema.String).pipe(Schema.maxItems(20)),
  partnerChannelIds: SlackImportPartnerChannelIdsSchema,
  text: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(4000)),
});

export const AnnounceSlackImportSuccess = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({ channelId: Schema.String, outcome: SlackAnnouncementOutcomeSchema }),
  ),
});

export const ConfirmSlackImportOptionsPayload = Schema.Struct({
  importId: SlackImportIdSchema,
  windowDays: Schema.Literal(30, 90),
  includeBookmarks: Schema.Boolean,
  includePins: Schema.Boolean,
  includeEmoji: Schema.Boolean,
  includeMemory: Schema.Boolean,
});

export const UpdateSlackImportRetentionPayload = Schema.Struct({
  importId: SlackImportIdSchema,
  keepExport: Schema.Boolean,
});

const SLACK_IMPORT_ACCESS_ERRORS = [
  SlackImportDisabledError,
  SlackImportNotFoundError,
  UnauthorizedError,
  DbError,
] as const;

export class SlackImportRPC extends RpcGroup.make(
  Rpc.make("BeginSlackImport", {
    payload: BeginSlackImportPayload,
    success: BeginSlackImportSuccess,
    error: Schema.Union(...SLACK_IMPORT_ACCESS_ERRORS, SlackImportStateError, GenericError),
  }),
  Rpc.make("CompleteSlackOAuth", {
    payload: CompleteSlackOAuthPayload,
    success: SlackImportIdSuccess,
    error: Schema.Union(
      ...SLACK_IMPORT_ACCESS_ERRORS,
      SlackOAuthHandoffInvalidError,
      SlackImportWorkspaceMismatchError,
      SlackImportStateError,
      GenericError,
    ),
  }),
  Rpc.make("ReserveSlackExportPart", {
    payload: ReserveSlackExportPartPayload,
    success: ReserveSlackExportPartSuccess,
    error: Schema.Union(
      ...SLACK_IMPORT_ACCESS_ERRORS,
      SlackImportStateError,
      SlackExportPartTooLargeError,
      SlackExportPartLimitError,
      GenericError,
    ),
  }),
  Rpc.make("CompleteSlackExportPart", {
    payload: CompleteSlackExportPartPayload,
    success: CompleteSlackExportPartSuccess,
    error: Schema.Union(
      ...SLACK_IMPORT_ACCESS_ERRORS,
      SlackImportStateError,
      SlackExportUploadMissingError,
      GenericError,
    ),
  }),
  Rpc.make("RetrySlackCircleProposal", {
    payload: SlackImportIdPayload,
    success: SlackImportIdSuccess,
    error: Schema.Union(...SLACK_IMPORT_ACCESS_ERRORS, SlackImportStateError, GenericError),
  }),
  Rpc.make("InviteSlackPeople", {
    payload: InviteSlackPeoplePayload,
    success: InviteSlackPeopleSuccess,
    error: Schema.Union(
      ...SLACK_IMPORT_ACCESS_ERRORS,
      SlackImportStateError,
      BetterAuthError,
      GenericError,
    ),
  }),
  Rpc.make("ConfirmSlackImportPartners", {
    payload: ConfirmSlackImportPartnersPayload,
    success: ConfirmSlackImportPartnersSuccess,
    error: Schema.Union(...SLACK_IMPORT_ACCESS_ERRORS, SlackImportStateError),
  }),
  Rpc.make("AnnounceSlackImport", {
    payload: AnnounceSlackImportPayload,
    success: AnnounceSlackImportSuccess,
    error: Schema.Union(
      ...SLACK_IMPORT_ACCESS_ERRORS,
      SlackImportStateError,
      SlackAnnouncementTooLongError,
      SlackApiError,
      SlackRateLimitedError,
      SlackTokenInvalidError,
      AgentEnvironmentDecryptionError,
      GenericError,
    ),
  }),
  Rpc.make("ConfirmSlackImportOptions", {
    payload: ConfirmSlackImportOptionsPayload,
    success: SlackImportIdSuccess,
    error: Schema.Union(...SLACK_IMPORT_ACCESS_ERRORS, SlackImportStateError, GenericError),
  }),
  Rpc.make("RetrySlackImport", {
    payload: SlackImportIdPayload,
    success: SlackImportIdSuccess,
    error: Schema.Union(...SLACK_IMPORT_ACCESS_ERRORS, SlackImportStateError, GenericError),
  }),
  Rpc.make("CancelSlackImport", {
    payload: SlackImportIdPayload,
    success: SlackImportIdSuccess,
    error: Schema.Union(...SLACK_IMPORT_ACCESS_ERRORS, SlackImportStateError, GenericError),
  }),
  Rpc.make("DismissSlackImport", {
    payload: SlackImportIdPayload,
    success: SlackImportIdSuccess,
    error: Schema.Union(...SLACK_IMPORT_ACCESS_ERRORS, SlackImportStateError, GenericError),
  }),
  Rpc.make("UpdateSlackImportRetention", {
    payload: UpdateSlackImportRetentionPayload,
    success: SlackImportIdSuccess,
    error: Schema.Union(...SLACK_IMPORT_ACCESS_ERRORS, SlackImportStateError),
  }),
).middleware(PaidRpcMiddleware) {}

const WorkspaceHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/workspace",
  group: WorkspaceRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const InviteHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/invite",
  group: InviteRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const MemberHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/member",
  group: MemberRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const OrganisationHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/organisation",
  group: OrganisationRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const NotificationsHttpProtocol = RpcServer.layerHttpRouter({
  path: "/wsrpc/notifications",
  group: NotificationsRPC,
  protocol: "websocket",
  spanPrefix: "ws",
  disableFatalDefects: true,
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const RealtimeActivityHttpProtocol = RpcServer.layerHttpRouter({
  path: "/wsrpc/activity",
  group: RealtimeActivityRPC,
  protocol: "websocket",
  spanPrefix: "ws",
  disableFatalDefects: true,
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const ModelHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/model",
  group: ModelRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const PushHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/push",
  group: PushRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const ConnectionsHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/connections",
  group: ConnectionsRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const AgentsHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/agents",
  group: AgentsRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const IntegrationsHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/integrations",
  group: IntegrationsRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const AgentEnvironmentVariablesHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/agent-environment-variables",
  group: AgentEnvironmentVariablesRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const WorkspaceDomainHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/workspace-domain",
  group: WorkspaceDomainRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const DomainJoinHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/domain-join",
  group: DomainJoinRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const McpHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/mcp",
  group: McpRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const ConnectHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/connect",
  group: ConnectRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const SlackImportHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/slack-import",
  group: SlackImportRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

export const AllRPCs = Layer.mergeAll(
  WorkspaceHttpProtocol,
  InviteHttpProtocol,
  MemberHttpProtocol,
  OrganisationHttpProtocol,
  NotificationsHttpProtocol,
  RealtimeActivityHttpProtocol,
  PushHttpProtocol,
  ModelHttpProtocol,
  ConnectionsHttpProtocol,
  AgentsHttpProtocol,
  IntegrationsHttpProtocol,
  AgentEnvironmentVariablesHttpProtocol,
  WorkspaceDomainHttpProtocol,
  DomainJoinHttpProtocol,
  McpHttpProtocol,
  SlackImportHttpProtocol,
  ConnectHttpProtocol,
);
