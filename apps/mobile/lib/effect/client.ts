import * as Sentry from "@sentry/effect/client";
import { Layer, ManagedRuntime } from "effect";
import { createEffectQueryFromManagedRuntime } from "effect-query";
import { APIClient } from "@/lib/effect/api";
import {
  AgentApprovalsRPCClient,
  AgentEnvironmentVariablesRPCClient,
  AgentsRPCClient,
  AppPublishRequestsRPCClient,
  ConnectionsRPCClient,
  ConnectRPCClient,
  DomainJoinRPCClient,
  IntegrationBlocksRPCClient,
  IntegrationsRPCClient,
  InviteRPCClient,
  McpConnectorsRPCClient,
  McpRPCClient,
  MemberRPCClient,
  ModelRPCClient,
  WorkspaceDomainRPCClient,
  WorkspaceRPCClient,
} from "@/lib/effect/rpc";
import { sentryOptions } from "@/lib/sentry";

const LiveLayer = Layer.mergeAll(
  APIClient.Default,
  MemberRPCClient.Default,
  WorkspaceRPCClient.Default,
  InviteRPCClient.Default,
  DomainJoinRPCClient.Default,
  WorkspaceDomainRPCClient.Default,
  ModelRPCClient.Default,
  AgentEnvironmentVariablesRPCClient.Default,
  AgentsRPCClient.Default,
  AgentApprovalsRPCClient.Default,
  AppPublishRequestsRPCClient.Default,
  ConnectionsRPCClient.Default,
  ConnectRPCClient.Default,
  IntegrationsRPCClient.Default,
  IntegrationBlocksRPCClient.Default,
  McpConnectorsRPCClient.Default,
  McpRPCClient.Default,
  // @ts-expect-error - monorepo type resolution skill issue, this works fine
  Sentry.effectLayer(sentryOptions),
);

export const ReintersectClientRuntime = ManagedRuntime.make(LiveLayer);

export const eq = createEffectQueryFromManagedRuntime(ReintersectClientRuntime);
