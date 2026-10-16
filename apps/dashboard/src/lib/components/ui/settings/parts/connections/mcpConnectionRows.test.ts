import type { Connection } from "@reintersect/backend/schema";
import { describe, expect, it } from "vitest";
import {
  STORY_CONNECTION,
  STORY_CONNECTION_EXPIRED,
  STORY_CONNECTOR_APP,
  STORY_CONNECTOR_OFF,
  STORY_SNAPSHOT_AT,
} from "$lib/components/ui/settings/parts/organisation/integrations/integrationStoryFixtures";
import { isMcpConnection, toMyMcpConnectionRows, withMcpConnections } from "./mcpConnectionRows";

const HUBBLE_ICON = "apps/app-hubble/icon.png";

const HUBBLE_CONNECTION = {
  ...STORY_CONNECTION,
  id: "connection-hubble",
  connectorId: STORY_CONNECTOR_APP.id,
  connector: STORY_CONNECTOR_APP,
};

const HUBBLE_CONNECTOR = {
  ...STORY_CONNECTOR_APP,
  app: { ...STORY_CONNECTOR_APP.app, iconAssetId: HUBBLE_ICON },
};

const composio = (overrides: Partial<Connection>): Connection => ({
  id: "acc_slack",
  toolkitSlug: "slack",
  toolkitName: "Slack",
  status: "ACTIVE",
  statusReason: null,
  isDisabled: false,
  createdAt: "2026-08-01T00:00:00.000Z",
  ...overrides,
});

describe("toMyMcpConnectionRows", () => {
  it("presents a custom server connection as a connected row keyed apart from other connections", () => {
    const [row] = toMyMcpConnectionRows({ connections: [STORY_CONNECTION], connectors: [] });

    expect(row).toStrictEqual({
      id: "mcp-connection-connection-linear",
      mcpConnectorId: "connector-linear",
      toolkitSlug: "linear",
      toolkitName: "Linear",
      status: "ACTIVE",
      statusReason: null,
      isDisabled: false,
      createdAt: new Date(STORY_SNAPSHOT_AT).toISOString(),
      appId: null,
      iconAssetId: null,
      host: "mcp.linear.app",
      reconnectable: false,
    });
  });

  it("takes an app server's logo from the workspace connectors", () => {
    const [withIcon] = toMyMcpConnectionRows({
      connections: [HUBBLE_CONNECTION],
      connectors: [STORY_CONNECTOR_OFF, HUBBLE_CONNECTOR],
    });
    const [beforeConnectorsSync] = toMyMcpConnectionRows({
      connections: [HUBBLE_CONNECTION],
      connectors: [],
    });

    expect(withIcon?.appId).toBe("app-hubble");
    expect(withIcon?.iconAssetId).toBe(HUBBLE_ICON);
    expect(beforeConnectorsSync?.appId).toBe("app-hubble");
    expect(beforeConnectorsSync?.iconAssetId).toBeNull();
  });

  it("offers reconnect only for an expired connection to a server members can still connect to", () => {
    const rows = toMyMcpConnectionRows({
      connections: [
        STORY_CONNECTION_EXPIRED,
        { ...STORY_CONNECTION_EXPIRED, id: "connection-off", connector: STORY_CONNECTOR_OFF },
        {
          ...STORY_CONNECTION_EXPIRED,
          id: "connection-hosted",
          connector: { ...STORY_CONNECTOR_APP, registrationMode: "ReintersectAuth" },
        },
      ],
      connectors: [],
    });

    expect(rows.map(({ status, reconnectable }) => ({ status, reconnectable }))).toStrictEqual([
      { status: "EXPIRED", reconnectable: true },
      { status: "EXPIRED", reconnectable: false },
      { status: "EXPIRED", reconnectable: false },
    ]);
  });

  it("leaves out a connection whose server has not synced yet", () => {
    const rows = toMyMcpConnectionRows({
      connections: [{ ...STORY_CONNECTION, connector: undefined }],
      connectors: [],
    });

    expect(rows).toStrictEqual([]);
  });
});

describe("withMcpConnections", () => {
  it("lists MCP and app connections together, newest first and then by name", () => {
    const mcpRows = toMyMcpConnectionRows({
      connections: [
        STORY_CONNECTION,
        { ...HUBBLE_CONNECTION, createdAt: Date.parse("2026-07-01T00:00:00.000Z") },
      ],
      connectors: [],
    });
    const merged = withMcpConnections(
      [
        composio({ id: "acc_slack", createdAt: "2026-08-01T00:00:00.000Z" }),
        composio({
          id: "acc_github",
          toolkitSlug: "github",
          toolkitName: "GitHub",
          createdAt: "2026-10-04T00:00:00.000Z",
        }),
        composio({
          id: "acc_asana",
          toolkitSlug: "asana",
          toolkitName: "Asana",
          createdAt: new Date(STORY_SNAPSHOT_AT).toISOString(),
        }),
      ],
      mcpRows,
    );

    expect(merged.map(({ toolkitName }) => toolkitName)).toStrictEqual([
      "GitHub",
      "Asana",
      "Linear",
      "Slack",
      "Hubble tools",
    ]);
    expect(merged.map(isMcpConnection)).toStrictEqual([false, false, true, false, true]);
  });
});
