import { FetchHttpClient, Socket } from "@effect/platform";
import { RpcClient, RpcSerialization } from "@effect/rpc";
import {
  AgentApprovalsRPC,
  AgentEnvironmentVariablesRPC,
  AgentsRPC,
  AppPublishRequestsRPC,
  ConnectionsRPC,
  ConnectRPC,
  DomainJoinRPC,
  IntegrationBlocksRPC,
  IntegrationsRPC,
  InviteRPC,
  McpConnectorsRPC,
  McpRPC,
  MemberRPC,
  ModelRPC,
  RealtimeActivityRPC,
  WorkspaceDomainRPC,
  WorkspaceRPC,
} from "@reintersect/backend/client";
import { Effect, Layer } from "effect";
import { fetch as expoFetch } from "expo/fetch";
import { auth } from "@/lib/auth";
import { API_URL } from "@/lib/constants";
import { transformClient } from "@/lib/effect/transformClient";

const httpProtocol = (path: string) =>
  RpcClient.layerProtocolHttp({
    transformClient,
    url: `${API_URL}/rpc/${path}`,
  }).pipe(
    Layer.provide([
      FetchHttpClient.layer.pipe(
        Layer.fresh,
        Layer.provide([
          Layer.succeed(FetchHttpClient.RequestInit, { credentials: "include" }),
          Layer.succeed(FetchHttpClient.Fetch, expoFetch as unknown as typeof globalThis.fetch),
        ]),
      ),
      RpcSerialization.layerNdjson,
    ]),
  );

export class MemberRPCClient extends Effect.Service<MemberRPCClient>()(
  "@reintersect/backend/client/MemberRPCClient",
  {
    dependencies: [httpProtocol("member")],
    scoped: RpcClient.make(MemberRPC),
  },
) {}

export class WorkspaceRPCClient extends Effect.Service<WorkspaceRPCClient>()(
  "@reintersect/backend/client/WorkspaceRPCClient",
  {
    dependencies: [httpProtocol("workspace")],
    scoped: RpcClient.make(WorkspaceRPC),
  },
) {}

export class InviteRPCClient extends Effect.Service<InviteRPCClient>()(
  "@reintersect/backend/client/InviteRPCClient",
  {
    dependencies: [httpProtocol("invite")],
    scoped: RpcClient.make(InviteRPC),
  },
) {}

export class DomainJoinRPCClient extends Effect.Service<DomainJoinRPCClient>()(
  "@reintersect/backend/client/DomainJoinRPCClient",
  {
    dependencies: [httpProtocol("domain-join")],
    scoped: RpcClient.make(DomainJoinRPC),
  },
) {}

export class WorkspaceDomainRPCClient extends Effect.Service<WorkspaceDomainRPCClient>()(
  "@reintersect/backend/client/WorkspaceDomainRPCClient",
  {
    dependencies: [httpProtocol("workspace-domain")],
    scoped: RpcClient.make(WorkspaceDomainRPC),
  },
) {}

export class ModelRPCClient extends Effect.Service<ModelRPCClient>()(
  "@reintersect/backend/client/ModelRPCClient",
  {
    dependencies: [httpProtocol("model")],
    scoped: RpcClient.make(ModelRPC),
  },
) {}

export class AgentEnvironmentVariablesRPCClient extends Effect.Service<AgentEnvironmentVariablesRPCClient>()(
  "@reintersect/backend/client/AgentEnvironmentVariablesRPCClient",
  {
    dependencies: [httpProtocol("agent-environment-variables")],
    scoped: RpcClient.make(AgentEnvironmentVariablesRPC),
  },
) {}

export class AgentsRPCClient extends Effect.Service<AgentsRPCClient>()(
  "@reintersect/backend/client/AgentsRPCClient",
  {
    dependencies: [httpProtocol("agents")],
    scoped: RpcClient.make(AgentsRPC),
  },
) {}

export class AgentApprovalsRPCClient extends Effect.Service<AgentApprovalsRPCClient>()(
  "@reintersect/backend/client/AgentApprovalsRPCClient",
  {
    dependencies: [httpProtocol("agent-approvals")],
    scoped: RpcClient.make(AgentApprovalsRPC),
  },
) {}

export class ConnectionsRPCClient extends Effect.Service<ConnectionsRPCClient>()(
  "@reintersect/backend/client/ConnectionsRPCClient",
  {
    dependencies: [httpProtocol("connections")],
    scoped: RpcClient.make(ConnectionsRPC),
  },
) {}

export class ConnectRPCClient extends Effect.Service<ConnectRPCClient>()(
  "@reintersect/backend/client/ConnectRPCClient",
  {
    dependencies: [httpProtocol("connect")],
    scoped: RpcClient.make(ConnectRPC),
  },
) {}

export class AppPublishRequestsRPCClient extends Effect.Service<AppPublishRequestsRPCClient>()(
  "@reintersect/backend/client/AppPublishRequestsRPCClient",
  {
    dependencies: [httpProtocol("app-publish-requests")],
    scoped: RpcClient.make(AppPublishRequestsRPC),
  },
) {}

export class IntegrationsRPCClient extends Effect.Service<IntegrationsRPCClient>()(
  "@reintersect/backend/client/IntegrationsRPCClient",
  {
    dependencies: [httpProtocol("integrations")],
    scoped: RpcClient.make(IntegrationsRPC),
  },
) {}

export class IntegrationBlocksRPCClient extends Effect.Service<IntegrationBlocksRPCClient>()(
  "@reintersect/backend/client/IntegrationBlocksRPCClient",
  {
    dependencies: [httpProtocol("integration-blocks")],
    scoped: RpcClient.make(IntegrationBlocksRPC),
  },
) {}

export class McpConnectorsRPCClient extends Effect.Service<McpConnectorsRPCClient>()(
  "@reintersect/backend/client/McpConnectorsRPCClient",
  {
    dependencies: [httpProtocol("mcp-connectors")],
    scoped: RpcClient.make(McpConnectorsRPC),
  },
) {}

export class McpRPCClient extends Effect.Service<McpRPCClient>()(
  "@reintersect/backend/client/McpRPCClient",
  {
    dependencies: [httpProtocol("mcp")],
    scoped: RpcClient.make(McpRPC),
  },
) {}

type HeaderCapableWebSocket = new (
  url: string,
  protocols?: string | Array<string>,
  options?: { readonly headers: Record<string, string> },
) => globalThis.WebSocket;

const activityWebSocketConstructor = Layer.succeed(
  Socket.WebSocketConstructor,
  (url, protocols) => {
    const WebSocketWithHeaders = globalThis.WebSocket as unknown as HeaderCapableWebSocket;
    return new WebSocketWithHeaders(url, protocols, {
      headers: { cookie: auth.getCookie(), "x-reintersect-product": "mobile" },
    });
  },
);

const socketProtocol = (path: string) =>
  RpcClient.layerProtocolSocket({ retryTransientErrors: true }).pipe(
    Layer.provide([
      Socket.layerWebSocket(`${API_URL.replace(/^http/, "ws")}${path}`).pipe(
        Layer.provide(activityWebSocketConstructor),
      ),
      RpcSerialization.layerNdjson,
    ]),
  );

export class RealtimeActivityRPCClient extends Effect.Service<RealtimeActivityRPCClient>()(
  "@reintersect/mobile/lib/effect/rpc/RealtimeActivityRPCClient",
  {
    dependencies: [socketProtocol("/wsrpc/activity")],
    scoped: RpcClient.make(RealtimeActivityRPC),
  },
) {}
