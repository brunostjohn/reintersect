import { Headers } from "@effect/platform";
import { BrowserSocket } from "@effect/platform-browser";
import { RpcClient, RpcSerialization } from "@effect/rpc";
import {
  AgentApprovalsRPC,
  AgentEnvironmentVariablesRPC,
  AgentsRPC,
  AppInstallsRPC,
  AppInvocationsRPC,
  AppPublishRequestsRPC,
  AppReferencesRPC,
  AppsRPC,
  CliDeviceRPC,
  ConnectionsRPC,
  DomainJoinRPC,
  IntegrationBlocksRPC,
  IntegrationsRPC,
  InviteRPC,
  McpConnectorsRPC,
  McpRPC,
  MemberRPC,
  ModelRPC,
  NotificationsRPC,
  OrganisationRPC,
  PushRPC,
  RealtimeActivityRPC,
  StoriesCollabRPC,
  WorkspaceDomainRPC,
  WorkspaceRPC,
} from "@reintersect/backend/client";
import { AtomRpc } from "@reintersect/effect-atom-svelte";
import { Effect, Layer } from "effect";
import { API_URL } from "$lib/constants";
import { httpProtocol } from "$lib/effect/httpProtocol";
import { BrowserTracerLayer } from "$lib/effect/tracer";
import { productHeaders } from "$lib/product";

interface SocketProtocolOptions {
  retryTransientErrors?: boolean;
}

/** NDJSON-over-WebSocket protocol, for streaming RPC groups. */
const socketProtocol = (
  path: string,
  { retryTransientErrors = true }: SocketProtocolOptions = {},
) =>
  Layer.mergeAll(
    Layer.locallyScoped(RpcClient.currentHeaders, Headers.fromInput(productHeaders())),
    RpcClient.layerProtocolSocket({ retryTransientErrors }).pipe(
      Layer.provide([
        BrowserSocket.layerWebSocket(`${API_URL}${path}`),
        RpcSerialization.layerNdjson,
      ]),
    ),
    BrowserTracerLayer,
  );

export class WorkspaceRPCClient extends Effect.Service<WorkspaceRPCClient>()(
  "@reintersect/backend/client/WorkspaceRPCClient",
  {
    scoped: RpcClient.make(WorkspaceRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/workspace`)],
  },
) {}

export class AgentEnvironmentVariablesRPCClient extends Effect.Service<AgentEnvironmentVariablesRPCClient>()(
  "@reintersect/backend/client/AgentEnvironmentVariablesRPCClient",
  {
    scoped: RpcClient.make(AgentEnvironmentVariablesRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/agent-environment-variables`)],
  },
) {}

export class AgentsRPCClient extends Effect.Service<AgentsRPCClient>()(
  "@reintersect/backend/client/AgentsRPCClient",
  {
    scoped: RpcClient.make(AgentsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/agents`)],
  },
) {}

export class InviteRPCClient extends Effect.Service<InviteRPCClient>()(
  "@reintersect/backend/client/InviteRPCClient",
  {
    scoped: RpcClient.make(InviteRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/invite`)],
  },
) {}

export class MemberRPCClient extends Effect.Service<MemberRPCClient>()(
  "@reintersect/backend/client/MemberRPCClient",
  {
    scoped: RpcClient.make(MemberRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/member`)],
  },
) {}

export class OrganisationRPCClient extends Effect.Service<OrganisationRPCClient>()(
  "@reintersect/backend/client/OrganisationRPCClient",
  {
    scoped: RpcClient.make(OrganisationRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/organisation`)],
  },
) {}

export class ModelRPCClient extends Effect.Service<ModelRPCClient>()(
  "@reintersect/backend/client/ModelRPCClient",
  {
    scoped: RpcClient.make(ModelRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/model`)],
  },
) {}

export class ConnectionsRPCClient extends Effect.Service<ConnectionsRPCClient>()(
  "@reintersect/backend/client/ConnectionsRPCClient",
  {
    scoped: RpcClient.make(ConnectionsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/connections`)],
  },
) {}

export class IntegrationsRPCClient extends Effect.Service<IntegrationsRPCClient>()(
  "@reintersect/backend/client/IntegrationsRPCClient",
  {
    scoped: RpcClient.make(IntegrationsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/integrations`)],
  },
) {}

export class DomainJoinRPCClient extends Effect.Service<DomainJoinRPCClient>()(
  "@reintersect/backend/client/DomainJoinRPCClient",
  {
    scoped: RpcClient.make(DomainJoinRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/domain-join`)],
  },
) {}

export class WorkspaceDomainRPCClient extends Effect.Service<WorkspaceDomainRPCClient>()(
  "@reintersect/backend/client/WorkspaceDomainRPCClient",
  {
    scoped: RpcClient.make(WorkspaceDomainRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/workspace-domain`)],
  },
) {}

export class McpRPCClient extends Effect.Service<McpRPCClient>()(
  "@reintersect/backend/client/McpRPCClient",
  {
    scoped: RpcClient.make(McpRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/mcp`)],
  },
) {}

export class AppInstallsRPCClient extends Effect.Service<AppInstallsRPCClient>()(
  "@reintersect/backend/client/AppInstallsRPCClient",
  {
    scoped: RpcClient.make(AppInstallsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/app-installs`)],
  },
) {}

export class AppsRPCClient extends Effect.Service<AppsRPCClient>()(
  "@reintersect/backend/client/AppsRPCClient",
  {
    scoped: RpcClient.make(AppsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/apps`)],
  },
) {}

export class AppPublishRequestsRPCClient extends Effect.Service<AppPublishRequestsRPCClient>()(
  "@reintersect/backend/client/AppPublishRequestsRPCClient",
  {
    scoped: RpcClient.make(AppPublishRequestsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/app-publish-requests`)],
  },
) {}

export class AgentApprovalsRPCClient extends Effect.Service<AgentApprovalsRPCClient>()(
  "@reintersect/backend/client/AgentApprovalsRPCClient",
  {
    scoped: RpcClient.make(AgentApprovalsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/agent-approvals`)],
  },
) {}

export class CliDeviceRPCClient extends Effect.Service<CliDeviceRPCClient>()(
  "@reintersect/backend/client/CliDeviceRPCClient",
  {
    scoped: RpcClient.make(CliDeviceRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/cli`)],
  },
) {}

export class McpConnectorsRPCClient extends Effect.Service<McpConnectorsRPCClient>()(
  "@reintersect/backend/client/McpConnectorsRPCClient",
  {
    scoped: RpcClient.make(McpConnectorsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/mcp-connectors`)],
  },
) {}

export class IntegrationBlocksRPCClient extends Effect.Service<IntegrationBlocksRPCClient>()(
  "@reintersect/backend/client/IntegrationBlocksRPCClient",
  {
    scoped: RpcClient.make(IntegrationBlocksRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/integration-blocks`)],
  },
) {}

export class AppInvocationsRPCClient extends Effect.Service<AppInvocationsRPCClient>()(
  "@reintersect/backend/client/AppInvocationsRPCClient",
  {
    scoped: RpcClient.make(AppInvocationsRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/app-invocations`)],
  },
) {}

export class AppReferencesRPCClient extends Effect.Service<AppReferencesRPCClient>()(
  "@reintersect/backend/client/AppReferencesRPCClient",
  {
    scoped: RpcClient.make(AppReferencesRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/app-references`)],
  },
) {}

export class NotificationsRPCClient extends AtomRpc.Tag<NotificationsRPCClient>()(
  "@reintersect/dashboard/effect/rpc/NotificationsRPCClient",
  {
    disableTracing: true,
    group: NotificationsRPC,
    protocol: socketProtocol("/wsrpc/notifications", { retryTransientErrors: false }),
  },
) {}

export class RealtimeActivityRPCClient extends AtomRpc.Tag<RealtimeActivityRPCClient>()(
  "@reintersect/dashboard/effect/rpc/RealtimeActivityRPCClient",
  {
    group: RealtimeActivityRPC,
    protocol: socketProtocol("/wsrpc/activity"),
  },
) {}

export class StoriesCollabRPCClient extends Effect.Service<StoriesCollabRPCClient>()(
  "@reintersect/backend/client/StoriesCollabRPCClient",
  {
    scoped: RpcClient.make(StoriesCollabRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/stories-collab`)],
  },
) {}

export class PushRPCClient extends Effect.Service<PushRPCClient>()(
  "@reintersect/dashboard/effect/rpc/PushRPCClient",
  {
    scoped: RpcClient.make(PushRPC),
    dependencies: [httpProtocol(`${API_URL}/rpc/push`)],
  },
) {}

export const RPCClient = Layer.mergeAll(
  IntegrationBlocksRPCClient.Default,
  AppInvocationsRPCClient.Default,
  AppReferencesRPCClient.Default,
  AgentEnvironmentVariablesRPCClient.Default,
  AgentsRPCClient.Default,
  WorkspaceRPCClient.Default,
  InviteRPCClient.Default,
  McpRPCClient.Default,
  AppInstallsRPCClient.Default,
  AppsRPCClient.Default,
  AppPublishRequestsRPCClient.Default,
  AgentApprovalsRPCClient.Default,
  CliDeviceRPCClient.Default,
  McpConnectorsRPCClient.Default,
  MemberRPCClient.Default,
  OrganisationRPCClient.Default,
  PushRPCClient.Default,
  StoriesCollabRPCClient.Default,
  ModelRPCClient.Default,
  ConnectionsRPCClient.Default,
  IntegrationsRPCClient.Default,
  DomainJoinRPCClient.Default,
  WorkspaceDomainRPCClient.Default,
);
