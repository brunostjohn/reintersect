import { Rpc, RpcGroup, RpcSerialization, RpcServer } from "@effect/rpc";
import {
  GenericError,
  MeilisearchError,
  PosthogError,
  RedisError,
  ResendError,
  S3Error,
  StripeError,
} from "@reintersect/effect/errors";
import {
  ActivityStateSchema,
  ActivityStreamEventSchema,
  NotificationSchema,
  TypingScopeSchema,
} from "@reintersect/effect/schema";
import { Layer, Schema } from "effect";
import { BetterAuthError, DbError, HashError, InviteError, UnauthorizedError } from "@/errors";
import { AuthRpcMiddleware, OrgRpcMiddleware, PaidRpcMiddleware } from "@/middleware/definitions";
import { InviteSchema, SubscriptionSchema } from "@/schema";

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
    success: NotificationSchema,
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

export const AllRPCs = Layer.mergeAll(
  WorkspaceHttpProtocol,
  InviteHttpProtocol,
  MemberHttpProtocol,
  OrganisationHttpProtocol,
  NotificationsHttpProtocol,
  RealtimeActivityHttpProtocol,
);
