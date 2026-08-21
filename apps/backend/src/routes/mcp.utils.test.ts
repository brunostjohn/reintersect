import type { McpConnectionSelection, McpConnectionToken } from "#routes/mcp.utils";
import { describe, expect, it } from "@effect/vitest";
import { toMcpConnections } from "#routes/mcp.utils";

const NOW = Date.UTC(2026, 7, 21, 12, 0, 0);

const selection = (overrides: Partial<McpConnectionSelection> = {}): McpConnectionSelection => ({
  clientId: "client_claude",
  clientName: "claude-code",
  clientVersion: "2.1.4",
  lastUsedAt: new Date(NOW - 60_000),
  createdAt: new Date(NOW - 3 * 86_400_000),
  client: { name: "Claude Code", icon: null },
  ...overrides,
});

const token = (clientId: string, expiresInMs: number): McpConnectionToken => ({
  clientId,
  refreshTokenExpiresAt: new Date(NOW + expiresInMs),
});

describe("toMcpConnections", () => {
  it("marks a client with a live refresh token as connected", () => {
    const [connection] = toMcpConnections({
      now: NOW,
      selections: [selection()],
      tokens: [token("client_claude", 86_400_000)],
    });

    expect(connection).toStrictEqual({
      clientId: "client_claude",
      name: "Claude Code",
      icon: null,
      clientName: "claude-code",
      clientVersion: "2.1.4",
      connectedAt: new Date(NOW - 3 * 86_400_000),
      lastUsedAt: new Date(NOW - 60_000),
      status: "connected",
    });
  });

  it("marks a client whose refresh token has expired as expired", () => {
    const [connection] = toMcpConnections({
      now: NOW,
      selections: [selection()],
      tokens: [token("client_claude", -1)],
    });

    expect(connection?.status).toBe("expired");
  });

  it("marks a client with no tokens at all as expired", () => {
    const [connection] = toMcpConnections({
      now: NOW,
      selections: [selection()],
      tokens: [],
    });

    expect(connection?.status).toBe("expired");
  });

  it("keeps the newest refresh token when a client has several", () => {
    const [connection] = toMcpConnections({
      now: NOW,
      selections: [selection()],
      tokens: [
        token("client_claude", -86_400_000),
        token("client_claude", 86_400_000),
        token("client_claude", -1),
      ],
    });

    expect(connection?.status).toBe("connected");
  });

  it("scopes token expiry to its own client", () => {
    const connections = toMcpConnections({
      now: NOW,
      selections: [
        selection(),
        selection({ clientId: "client_cursor", client: { name: "Cursor", icon: null } }),
      ],
      tokens: [token("client_claude", 86_400_000)],
    });

    expect(connections.map((connection) => [connection.clientId, connection.status])).toStrictEqual(
      [
        ["client_claude", "connected"],
        ["client_cursor", "expired"],
      ],
    );
  });

  it("preserves a missing last-used timestamp and version", () => {
    const [connection] = toMcpConnections({
      now: NOW,
      selections: [selection({ lastUsedAt: null, clientName: null, clientVersion: null })],
      tokens: [token("client_claude", 86_400_000)],
    });

    expect(connection?.lastUsedAt).toBeNull();
    expect(connection?.clientName).toBeNull();
    expect(connection?.clientVersion).toBeNull();
  });

  it("returns nothing when there are no selections", () => {
    expect(toMcpConnections({ now: NOW, selections: [], tokens: [] })).toStrictEqual([]);
  });
});
