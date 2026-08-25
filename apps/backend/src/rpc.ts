import { Rpc, RpcGroup, RpcSerialization, RpcServer } from "@effect/rpc";
import {
  GenericError,
  MeilisearchError,
  ModelOauthError,
  NotFoundError,
  PosthogError,
  RedisError,
  ResendError,
  S3Error,
  StripeError,
} from "@reintersect/effect/errors";
import {
  ActivityStateSchema,
  ActivityStreamEventSchema,
  CompletedOauthSchema,
  DeviceAuthProgressSchema,
  ModelDetails,
  ModelProviderSchema,
  NotificationStreamEventSchema,
  SetupFlowKindSchema,
  SetupFlowSchema,
  TypingScopeSchema,
} from "@reintersect/effect/schema";
import { Layer, Schema } from "effect";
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
  BeginIntegrationPayloadSchema,
  BegunIntegrationSchema,
  ConnectionSchema,
  ConnectionStatusSchema,
  GithubInstallStatusSchema,
  IntegrationConnectionSchema,
  IntegrationProviderSchema,
  InviteSchema,
  McpConnectionSchema,
  SubscriptionSchema,
  ToolkitDetailsSchema,
  ToolkitSummarySchema,
  ToolMetaSchema,
} from "#schema/index";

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
  Rpc.make("GetToolMetas", {
    payload: {
      toolIds: Schema.Array(Schema.String),
    },
    success: Schema.Array(ToolMetaSchema),
    error: Schema.Union(DbError, GenericError, RedisError, ModelError),
  }),
  Rpc.make("GetAvailableModels", {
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
    payload: {
      toolkitSlug: Schema.String,
    },
    success: Schema.Struct({
      connectedAccountId: Schema.NullOr(Schema.String),
      redirectUrl: Schema.NullOr(Schema.String),
      status: ConnectionStatusSchema,
      ownedProvider: Schema.NullOr(IntegrationProviderSchema),
    }),
    error: Schema.Union(ConnectionError, IntegrationError),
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

export class IntegrationsRPC extends RpcGroup.make(
  Rpc.make("ListIntegrations", {
    success: Schema.Array(IntegrationConnectionSchema),
    error: IntegrationError,
  }),
  Rpc.make("BeginIntegration", {
    payload: {
      provider: IntegrationProviderSchema,
      returnTo: Schema.optional(Schema.String),
    },
    success: Schema.Struct({
      authorizeUrl: Schema.String,
    }),
    error: IntegrationError,
  }),
  Rpc.make("ReconcileGithubInstallation", {
    success: Schema.Struct({
      status: GithubInstallStatusSchema,
      installUrl: Schema.String,
    }),
    error: IntegrationError,
  }),
  Rpc.make("BeginWorkspaceIntegration", {
    payload: BeginIntegrationPayloadSchema,
    success: BegunIntegrationSchema,
    error: Schema.Union(IntegrationError, UnauthorizedError),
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

const IntegrationsHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/integrations",
  group: IntegrationsRPC,
  protocol: "http",
}).pipe(Layer.provide(RpcSerialization.layerNdjson));

const McpHttpProtocol = RpcServer.layerHttpRouter({
  path: "/rpc/mcp",
  group: McpRPC,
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
  IntegrationsHttpProtocol,
  McpHttpProtocol,
);
