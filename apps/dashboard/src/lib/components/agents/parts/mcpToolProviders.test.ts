import { describe, expect, it } from "vitest";
import { STORY_DEPLOYS_CONNECTOR, STORY_NOTION_CONNECTOR } from "./connectorItemFixtures";
import { mcpToolProviderOf } from "./mcpToolProviders";

const SPACED = {
  connectorId: "connector-spaced",
  slug: "acme deploys",
  name: "Acme Deploys Staging",
  app: null,
};

const NESTED = {
  connectorId: "connector-nested",
  slug: "notion__eu",
  name: "Notion EU",
  app: null,
};

describe("mcpToolProviderOf", () => {
  it("names the workspace connector behind an MCP tool key", () => {
    expect(mcpToolProviderOf("mcp_notion__create_page", [STORY_NOTION_CONNECTOR])).toEqual({
      toolkitSlug: "notion",
      name: "Notion",
      toolName: "create page",
      connector: { connectorId: "connector-notion", appId: null, iconAssetId: null },
    });
  });

  it("carries the connector's app identity for its icon", () => {
    expect(mcpToolProviderOf("mcp_deploys__promote", [STORY_DEPLOYS_CONNECTOR])?.connector).toEqual(
      { connectorId: "connector-deploys", appId: "app-story", iconAssetId: null },
    );
  });

  it("matches a slug the key made key-safe", () => {
    expect(mcpToolProviderOf("mcp_acme_deploys__promote", [SPACED])?.name).toBe(
      "Acme Deploys Staging",
    );
  });

  it("prefers the longest connector slug that prefixes the key", () => {
    expect(
      mcpToolProviderOf("mcp_notion__eu__search", [STORY_NOTION_CONNECTOR, NESTED])?.name,
    ).toBe("Notion EU");
  });

  it("leaves a key no workspace connector owns unnamed", () => {
    expect(mcpToolProviderOf("mcp_github__create_issue", [STORY_NOTION_CONNECTOR])).toBeUndefined();
  });
});
