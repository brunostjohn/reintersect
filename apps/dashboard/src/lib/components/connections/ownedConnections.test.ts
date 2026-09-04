import type { Connection } from "@reintersect/backend/schema";
import { describe, expect, it } from "vitest";
import {
  isOwnedConnection,
  isWorkspaceIntegrationConnection,
  mergeConnections,
  toOwnedConnections,
  toWorkspaceIntegrationConnections,
} from "./ownedConnections";

const composio = (overrides: Partial<Connection>): Connection => ({
  id: "acc_1",
  toolkitSlug: "slack",
  toolkitName: "Slack",
  status: "ACTIVE",
  statusReason: null,
  isDisabled: false,
  createdAt: "2026-08-01T00:00:00.000Z",
  ...overrides,
});

describe("toOwnedConnections", () => {
  it("keys rows on the integration connection id, never the composio account id", () => {
    const [row] = toOwnedConnections([
      {
        id: "conn_github",
        provider: "Github",
        composioConnectedAccountId: "acc_github",
        refreshFailedAt: null,
        createdAt: Date.parse("2026-08-10T00:00:00.000Z"),
      },
    ]);

    expect(row.id).toBe("conn_github");
    expect(row.toolkitSlug).toBe("github");
    expect(row.toolkitName).toBe("GitHub");
    expect(row.status).toBe("ACTIVE");
    expect(row.statusReason).toBeNull();
    expect(row.createdAt).toBe("2026-08-10T00:00:00.000Z");
  });

  it("flags a row whose composio link never landed, because agent tools come from composio", () => {
    const [row] = toOwnedConnections([
      {
        id: "conn_linear",
        provider: "Linear",
        composioConnectedAccountId: null,
        refreshFailedAt: null,
        createdAt: 0,
      },
    ]);

    expect(row.toolkitName).toBe("Linear");
    expect(row.statusReason).toBe("Connected, but its tools are still finishing setup");
  });

  it("maps a failed refresh onto the existing EXPIRED badge", () => {
    const [row] = toOwnedConnections([
      {
        id: "c",
        provider: "Github",
        composioConnectedAccountId: null,
        refreshFailedAt: 1,
        createdAt: 0,
      },
    ]);

    expect(row.status).toBe("EXPIRED");
  });
});

describe("mergeConnections", () => {
  const owned = toOwnedConnections([
    {
      id: "conn_github",
      provider: "Github",
      composioConnectedAccountId: "acc_github",
      refreshFailedAt: null,
      createdAt: Date.parse("2026-08-10T00:00:00.000Z"),
    },
  ]);

  it("suppresses the composio row for a provider we own", () => {
    const merged = mergeConnections({
      composio: [composio({ id: "acc_github", toolkitSlug: "github", toolkitName: "GitHub" })],
      owned,
      workspaceIntegrations: [],
    });

    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe("conn_github");
  });

  it("suppresses it even when the composio link failed and the ids cannot match", () => {
    const unlinked = toOwnedConnections([
      {
        id: "conn_linear",
        provider: "Linear",
        composioConnectedAccountId: null,
        refreshFailedAt: null,
        createdAt: 0,
      },
    ]);

    const merged = mergeConnections({
      composio: [composio({ id: "acc_linear", toolkitSlug: "linear", toolkitName: "Linear" })],
      owned: unlinked,
      workspaceIntegrations: [],
    });

    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe("conn_linear");
  });

  it("keeps unrelated composio connections and sorts newest first", () => {
    const merged = mergeConnections({
      composio: [
        composio({ id: "acc_slack", createdAt: "2026-08-01T00:00:00.000Z" }),
        composio({
          id: "acc_notion",
          toolkitSlug: "notion",
          toolkitName: "Notion",
          createdAt: "2026-08-12T00:00:00.000Z",
        }),
      ],
      owned,
      workspaceIntegrations: [],
    });

    expect(merged.map(({ id }) => id)).toEqual(["acc_notion", "conn_github", "acc_slack"]);
  });

  it("presents the search provider without its vendor name", () => {
    const merged = mergeConnections({
      composio: [
        composio({
          id: "acc_search",
          toolkitSlug: "composio_search",
          toolkitName: "Composio Search",
          statusReason: "Composio connection failed",
        }),
      ],
      owned: [],
      workspaceIntegrations: [],
    });

    expect(merged[0].toolkitName).toBe("Web search");
    expect(merged[0].statusReason).toBe("connection failed");
  });
});

describe("isOwnedConnection", () => {
  it("separates owned rows from composio rows so removal picks the right RPC", () => {
    const [owned] = toOwnedConnections([
      {
        id: "c",
        provider: "Github",
        composioConnectedAccountId: null,
        refreshFailedAt: null,
        createdAt: 0,
      },
    ]);

    expect(isOwnedConnection(owned)).toBe(true);
    expect(isOwnedConnection(composio({}))).toBe(false);
  });
});

describe("workspace integration rows", () => {
  const workspaceRows = toWorkspaceIntegrationConnections([
    {
      id: "wi_github",
      provider: "Github",
      status: "Active",
      refreshFailedAt: null,
      createdAt: Date.parse("2026-08-20T00:00:00.000Z"),
    },
  ]);

  it("maps workspace status onto the connection contract", () => {
    const [suspended, revoked, stale] = toWorkspaceIntegrationConnections([
      { id: "a", provider: "Github", status: "Suspended", refreshFailedAt: null, createdAt: 0 },
      { id: "b", provider: "Linear", status: "Revoked", refreshFailedAt: null, createdAt: 0 },
      { id: "c", provider: "Linear", status: "Active", refreshFailedAt: 1, createdAt: 0 },
    ]);

    expect(suspended?.status).toBe("INACTIVE");
    expect(revoked?.status).toBe("REVOKED");
    expect(stale?.status).toBe("EXPIRED");
    expect(suspended?.scope).toBe("workspace");
    expect(suspended !== undefined && isWorkspaceIntegrationConnection(suspended)).toBe(true);
  });

  it("suppresses the workspace composio mirror but keeps the personal pair", () => {
    const owned = toOwnedConnections([
      {
        id: "conn_github",
        provider: "Github",
        composioConnectedAccountId: "acc_github",
        refreshFailedAt: null,
        createdAt: Date.parse("2026-08-10T00:00:00.000Z"),
      },
    ]);

    const merged = mergeConnections({
      composio: [
        composio({ id: "acc_github", toolkitSlug: "github", toolkitName: "GitHub" }),
        {
          ...composio({ id: "acc_ws_github", toolkitSlug: "github", toolkitName: "GitHub" }),
          scope: "workspace" as const,
        },
        {
          ...composio({ id: "acc_ws_posthog", toolkitSlug: "posthog", toolkitName: "PostHog" }),
          scope: "workspace" as const,
        },
      ],
      owned,
      workspaceIntegrations: workspaceRows,
    });

    expect(merged.map(({ id }) => id).sort()).toStrictEqual([
      "acc_ws_posthog",
      "conn_github",
      "workspace-integration-wi_github",
    ]);
  });
});
