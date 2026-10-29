import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { AgentApprovalsRPC } from "#agentApprovals/rpc";
import { IntegrationBlocksRPC } from "#apps/blocks/rpc";
import { AppInstallsRPC } from "#apps/install/rpc";
import { AppInvocationsRPC } from "#apps/invocations/rpc";
import { AppPublishRequestsRPC } from "#apps/publishRequests/rpc";
import { AppReferencesRPC } from "#apps/references/rpc";
import { AppsRPC } from "#apps/registry/rpc";
import { StoriesCollabRPC } from "#collab/auth/rpc";
import { McpConnectorsRPC } from "#mcpConnectors/rpc";
import {
  AgentEnvironmentVariablesRPC,
  AgentsRPC,
  ChatImportJoinRPC,
  ChatImportRPC,
  ConnectionsRPC,
  ConnectRPC,
  DomainJoinRPC,
  IntegrationsRPC,
  InviteRPC,
  McpRPC,
  MemberRPC,
  ModelRPC,
  NotificationsRPC,
  OrganisationRPC,
  PushRPC,
  RealtimeActivityRPC,
  WorkspaceDomainRPC,
  WorkspaceRPC,
} from "#rpc";

const SERVED_GROUPS = [
  WorkspaceRPC,
  InviteRPC,
  MemberRPC,
  OrganisationRPC,
  NotificationsRPC,
  RealtimeActivityRPC,
  ModelRPC,
  PushRPC,
  ConnectionsRPC,
  AgentsRPC,
  IntegrationsRPC,
  AgentEnvironmentVariablesRPC,
  WorkspaceDomainRPC,
  DomainJoinRPC,
  McpRPC,
  ConnectRPC,
  ChatImportRPC,
  ChatImportJoinRPC,
  AppsRPC,
  AgentApprovalsRPC,
  AppInstallsRPC,
  AppPublishRequestsRPC,
  AppReferencesRPC,
  IntegrationBlocksRPC,
  AppInvocationsRPC,
  McpConnectorsRPC,
  StoriesCollabRPC,
];

describe("served RPC groups", () => {
  it("never reuse a tag, because handlers share one context keyed by tag", () => {
    const tags = SERVED_GROUPS.flatMap((group) => [...group.requests.keys()]);
    const duplicates = Array.dedupe(tags.filter((tag, index) => tags.indexOf(tag) !== index));

    expect(duplicates).toEqual([]);
  });
});
