import { FetchHttpClient, HttpClient, HttpClientRequest } from "@effect/platform";
import { BrowserSocket } from "@effect/platform-browser";
import { RpcClient, RpcSerialization } from "@effect/rpc";
import { AtomRpc } from "@effect-atom/atom-react";
import { API_URL } from "@lib/constants";
import {
  InviteRPC,
  MemberRPC,
  NotificationsRPC,
  OrganisationRPC,
  PostRPC,
  WorkspaceRPC,
} from "@reintersect/backend/client";
import { Effect, Layer } from "effect";
import { auth } from "@/lib/auth";

const WorkspaceRPCProtocol = RpcClient.layerProtocolHttp({
  url: `${API_URL}/rpc/workspace`,
  transformClient: (client) =>
    client.pipe(
      HttpClient.mapRequest((request) => {
        const cookie = auth.getCookie();

        return request.pipe(HttpClientRequest.setHeader("cookie", cookie));
      }),
    ),
}).pipe(
  Layer.provide([
    FetchHttpClient.layer.pipe(
      Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
    ),
    RpcSerialization.layerNdjson,
  ]),
);

export class WorkspaceRPCClient extends Effect.Service<WorkspaceRPCClient>()(
  "@reintersect/backend/client/WorkspaceRPCClient",
  {
    scoped: RpcClient.make(WorkspaceRPC),
    dependencies: [WorkspaceRPCProtocol],
  },
) {}

const InviteRPCProtocol = RpcClient.layerProtocolHttp({
  url: `${API_URL}/rpc/invite`,
  transformClient: (client) =>
    client.pipe(
      HttpClient.mapRequest((request) => {
        const cookie = auth.getCookie();

        return request.pipe(HttpClientRequest.setHeader("cookie", cookie));
      }),
    ),
}).pipe(
  Layer.provide([
    FetchHttpClient.layer.pipe(
      Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
    ),
    RpcSerialization.layerNdjson,
  ]),
);

export class InviteRPCClient extends Effect.Service<InviteRPCClient>()(
  "@reintersect/backend/client/InviteRPCClient",
  {
    scoped: RpcClient.make(InviteRPC),
    dependencies: [InviteRPCProtocol],
  },
) {}

const MemberRPCProtocol = RpcClient.layerProtocolHttp({
  url: `${API_URL}/rpc/member`,
  transformClient: (client) =>
    client.pipe(
      HttpClient.mapRequest((request) => {
        const cookie = auth.getCookie();

        return request.pipe(HttpClientRequest.setHeader("cookie", cookie));
      }),
    ),
}).pipe(
  Layer.provide([
    FetchHttpClient.layer.pipe(
      Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
    ),
    RpcSerialization.layerNdjson,
  ]),
);

export class MemberRPCClient extends Effect.Service<MemberRPCClient>()(
  "@reintersect/backend/client/MemberRPCClient",
  {
    scoped: RpcClient.make(MemberRPC),
    dependencies: [MemberRPCProtocol],
  },
) {}

const OrganisationRPCProtocol = RpcClient.layerProtocolHttp({
  url: `${API_URL}/rpc/organisation`,
  transformClient: (client) =>
    client.pipe(
      HttpClient.mapRequest((request) => {
        const cookie = auth.getCookie();

        return request.pipe(HttpClientRequest.setHeader("cookie", cookie));
      }),
    ),
}).pipe(
  Layer.provide([
    FetchHttpClient.layer.pipe(
      Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
    ),
    RpcSerialization.layerNdjson,
  ]),
);

export class OrganisationRPCClient extends Effect.Service<OrganisationRPCClient>()(
  "@reintersect/backend/client/OrganisationRPCClient",
  {
    scoped: RpcClient.make(OrganisationRPC),
    dependencies: [OrganisationRPCProtocol],
  },
) {}

const NotificationsRPCProtocol = RpcClient.layerProtocolSocket({
  retryTransientErrors: true,
}).pipe(
  Layer.provide([
    BrowserSocket.layerWebSocket(`${API_URL}/wsrpc/notifications`),
    RpcSerialization.layerNdjson,
  ]),
);

export class NotificationsRPCClient extends AtomRpc.Tag<NotificationsRPCClient>()(
  "@reintersect/dashboard/effect/rpc/NotificationsRPCClient",
  {
    group: NotificationsRPC,
    protocol: NotificationsRPCProtocol,
  },
) {}

const PostRPCProtocol = RpcClient.layerProtocolSocket({
  retryTransientErrors: true,
}).pipe(
  Layer.provide([
    BrowserSocket.layerWebSocket(`${API_URL}/wsrpc/post`),
    RpcSerialization.layerNdjson,
  ]),
);

export class PostRPCClient extends Effect.Service<PostRPCClient>()(
  "@reintersect/dashboard/effect/rpc/PostRPCClient",
  {
    scoped: RpcClient.make(PostRPC),
    dependencies: [PostRPCProtocol],
  },
) {}

export const RPCClient = Layer.mergeAll(
  WorkspaceRPCClient.Default,
  InviteRPCClient.Default,
  MemberRPCClient.Default,
  OrganisationRPCClient.Default,
  PostRPCClient.Default,
);
