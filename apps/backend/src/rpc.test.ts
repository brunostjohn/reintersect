import { Array } from "effect";
import { describe, expect, it } from "vitest";
import {
  AgentEnvironmentVariablesRPC,
  AgentsRPC,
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
  SlackImportRPC,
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
  SlackImportRPC,
];

describe("served RPC groups", () => {
  it("never reuse a tag, because handlers share one context keyed by tag", () => {
    const tags = SERVED_GROUPS.flatMap((group) => [...group.requests.keys()]);
    const duplicates = Array.dedupe(tags.filter((tag, index) => tags.indexOf(tag) !== index));

    expect(duplicates).toEqual([]);
  });
});
