import type { Connection } from "@reintersect/backend/schema";
import { describe, expect, it } from "vitest";
import { isOwnedConnection, mergeConnections, toOwnedConnections } from "./ownedConnections";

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
      { id: "c", provider: "Github", refreshFailedAt: 1, createdAt: 0 },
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
    const merged = mergeConnections(
      [composio({ id: "acc_github", toolkitSlug: "github", toolkitName: "GitHub" })],
      owned,
    );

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

    const merged = mergeConnections(
      [composio({ id: "acc_linear", toolkitSlug: "linear", toolkitName: "Linear" })],
      unlinked,
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe("conn_linear");
  });

  it("keeps unrelated composio connections and sorts newest first", () => {
    const merged = mergeConnections(
      [
        composio({ id: "acc_slack", createdAt: "2026-08-01T00:00:00.000Z" }),
        composio({
          id: "acc_notion",
          toolkitSlug: "notion",
          toolkitName: "Notion",
          createdAt: "2026-08-12T00:00:00.000Z",
        }),
      ],
      owned,
    );

    expect(merged.map(({ id }) => id)).toEqual(["acc_notion", "conn_github", "acc_slack"]);
  });
});

describe("isOwnedConnection", () => {
  it("separates owned rows from composio rows so removal picks the right RPC", () => {
    const [owned] = toOwnedConnections([{ id: "c", provider: "Github", createdAt: 0 }]);

    expect(isOwnedConnection(owned)).toBe(true);
    expect(isOwnedConnection(composio({}))).toBe(false);
  });
});
