import { describe, expect, test } from "vitest";
import { settingsDestination } from "./settingsDestination";

describe("settingsDestination", () => {
  test.each([
    ["/settings", "index"],
    ["/settings/profile", "profile"],
    ["/settings/agents", "agents"],
    ["/settings/agents/env-vars", "agentsEnvVars"],
    ["/settings/agents/memory", "agentsMemory"],
    ["/settings/public-links", "publicLinks"],
    ["/settings/developer/api-keys", "apiKeys"],
    ["/settings/workspace/emoji", "workspaceEmoji"],
    ["/settings/workspace/calls", "workspaceCalls"],
    ["/settings/workspace/referrals", "workspaceReferrals"],
  ])("routes %s to the %s page every member can open", (href, page) => {
    expect(settingsDestination(href)).toEqual({ kind: "member", page });
  });

  test.each([
    ["/settings/workspace", "workspace"],
    ["/settings/workspace/billing", "workspaceBilling"],
    ["/settings/workspace/integrations", "workspaceIntegrations"],
    ["/settings/workspace/public-links", "workspacePublicLinks"],
    ["/settings/workspace/imports", "workspaceImports"],
    ["/settings/workspace/agents", "workspaceAgents"],
    ["/settings/workspace/agents/env-vars", "workspaceAgentsEnvVars"],
    ["/settings/workspace/agents/memory", "workspaceAgentsMemory"],
    ["/settings/workspace/agents/repositories", "workspaceAgentsRepositories"],
    ["/settings/workspace/members", "workspaceMembers"],
    ["/settings/workspace/members?filter=pending", "workspaceInvites"],
    ["/settings/workspace/invites?invite=true", "workspaceInvites"],
  ])("routes %s to the admin %s page", (href, page) => {
    expect(settingsDestination(href)).toEqual({ kind: "admin", page });
  });

  test.each([
    ["/settings/circle/design", "overview"],
    ["/settings/circle/design/general", "general"],
    ["/settings/circle/design/members", "members"],
    ["/settings/circle/design/emoji", "emoji"],
    ["/settings/circle/design/webhooks?new=1", "webhooks"],
    ["/settings/circle/design/statuses", "statuses"],
  ])("routes %s to the circle %s tab", (href, tab) => {
    expect(settingsDestination(href)).toEqual({ kind: "circle", slug: "design", tab });
  });

  test.each([
    "/settings/notifications",
    "/settings/preferences",
    "/settings/mcp",
    "/settings/agents/connectors",
    "/settings/workspace/members?filter=admins",
    "/settings/circle/design/apps",
    "/settings/circle/design/integrations/github",
    "/passport?from=settings",
    "/circles/design",
  ])("has no warmed destination for %s", (href) => {
    expect(settingsDestination(href)).toBeUndefined();
  });
});
