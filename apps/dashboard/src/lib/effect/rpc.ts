import { FetchHttpClient } from "@effect/platform";
import { BrowserSocket } from "@effect/platform-browser";
import { RpcClient, RpcSerialization } from "@effect/rpc";
import {
  InviteRPC,
  MemberRPC,
  NotificationsRPC,
  OrganisationRPC,
  RealtimeActivityRPC,
  WorkspaceRPC,
} from "@reintersect/backend/client";
import { AtomRpc } from "@reintersect/effect-atom-svelte";
import { Effect, Layer } from "effect";
import { API_URL } from "$lib/constants";

/** NDJSON-over-HTTP protocol with credentials, for request/response RPC groups. */
const httpProtocol = (path: string) =>
  RpcClient.layerProtocolHttp({ url: `${API_URL}${path}` }).pipe(
    Layer.provide([
      FetchHttpClient.layer.pipe(
        Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" })),
      ),
      RpcSerialization.layerNdjson,
    ]),
  );

/** NDJSON-over-WebSocket protocol, for streaming RPC groups. */
const socketProtocol = (path: string) =>
  RpcClient.layerProtocolSocket({ retryTransientErrors: true }).pipe(
    Layer.provide([
      BrowserSocket.layerWebSocket(`${API_URL}${path}`),
      RpcSerialization.layerNdjson,
    ]),
  );

export class WorkspaceRPCClient extends Effect.Service<WorkspaceRPCClient>()(
  "@reintersect/backend/client/WorkspaceRPCClient",
  {
    scoped: RpcClient.make(WorkspaceRPC),
    dependencies: [httpProtocol("/rpc/workspace")],
  },
) {}

export class InviteRPCClient extends Effect.Service<InviteRPCClient>()(
  "@reintersect/backend/client/InviteRPCClient",
  {
    scoped: RpcClient.make(InviteRPC),
    dependencies: [httpProtocol("/rpc/invite")],
  },
) {}

export class MemberRPCClient extends Effect.Service<MemberRPCClient>()(
  "@reintersect/backend/client/MemberRPCClient",
  {
    scoped: RpcClient.make(MemberRPC),
    dependencies: [httpProtocol("/rpc/member")],
  },
) {}

export class OrganisationRPCClient extends Effect.Service<OrganisationRPCClient>()(
  "@reintersect/backend/client/OrganisationRPCClient",
  {
    scoped: RpcClient.make(OrganisationRPC),
    dependencies: [httpProtocol("/rpc/organisation")],
  },
) {}

export class NotificationsRPCClient extends AtomRpc.Tag<NotificationsRPCClient>()(
  "@reintersect/dashboard/effect/rpc/NotificationsRPCClient",
  {
    group: NotificationsRPC,
    protocol: socketProtocol("/wsrpc/notifications"),
  },
) {}

export class RealtimeActivityRPCClient extends AtomRpc.Tag<RealtimeActivityRPCClient>()(
  "@reintersect/dashboard/effect/rpc/RealtimeActivityRPCClient",
  {
    group: RealtimeActivityRPC,
    protocol: socketProtocol("/wsrpc/activity"),
  },
) {}

export const RPCClient = Layer.mergeAll(
  WorkspaceRPCClient.Default,
  InviteRPCClient.Default,
  MemberRPCClient.Default,
  OrganisationRPCClient.Default,
);
