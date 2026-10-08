import * as Sentry from "@sentry/effect/client";
import { Layer, ManagedRuntime } from "effect";
import { createEffectQueryFromManagedRuntime } from "effect-query";
import { APIClient } from "@/lib/effect/api";
import {
  AgentEnvironmentVariablesRPCClient,
  AgentsRPCClient,
  ConnectionsRPCClient,
  ConnectRPCClient,
  DomainJoinRPCClient,
  IntegrationsRPCClient,
  InviteRPCClient,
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
  ConnectionsRPCClient.Default,
  ConnectRPCClient.Default,
  IntegrationsRPCClient.Default,
  McpRPCClient.Default,
  // @ts-expect-error - monorepo type resolution skill issue, this works fine
  Sentry.effectLayer(sentryOptions),
);

export const ReintersectClientRuntime = ManagedRuntime.make(LiveLayer);

export const eq = createEffectQueryFromManagedRuntime(ReintersectClientRuntime);
