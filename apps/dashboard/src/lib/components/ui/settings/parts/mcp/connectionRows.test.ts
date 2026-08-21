import type { McpConnection } from "@reintersect/backend/schema";
import { describe, expect, it } from "vitest";
import { connectionSubtitle, toMcpConnectionRow } from "./connectionRows";

const CONNECTED_AT = new Date("2026-08-18T12:00:00.000Z");
const LAST_USED_AT = new Date("2026-08-21T10:00:00.000Z");

const connection = (overrides: Partial<McpConnection> = {}): McpConnection => ({
  clientId: "client_claude",
  name: "Claude Code",
  icon: null,
  clientName: "claude-code",
  clientVersion: "2.1.4",
  connectedAt: CONNECTED_AT,
  lastUsedAt: LAST_USED_AT,
  status: "connected",
  ...overrides,
});

describe("toMcpConnectionRow", () => {
  it("keeps the registered name and the reported version apart", () => {
    expect(toMcpConnectionRow(connection())).toStrictEqual({
      clientId: "client_claude",
      name: "Claude Code",
      client: "claude-code",
      logo: null,
      version: "2.1.4",
      connectedAt: CONNECTED_AT,
      lastUsedAt: LAST_USED_AT,
      needsReconnect: false,
    });
  });

  it("flags an expired connection as needing reconnection", () => {
    expect(toMcpConnectionRow(connection({ status: "expired" })).needsReconnect).toBe(true);
  });

  it("drops a version the client did not report", () => {
    expect(toMcpConnectionRow(connection({ clientVersion: null })).version).toBeNull();
    expect(toMcpConnectionRow(connection({ clientVersion: "  " })).version).toBeNull();
  });

  it("falls back to the MCP-declared name when the registered name matches nothing", () => {
    expect(toMcpConnectionRow(connection({ name: "Some Other Agent" })).client).toBe("claude-code");
  });

  it("leaves the tab unmatched when neither name is recognised", () => {
    expect(
      toMcpConnectionRow(connection({ name: "mcp-use Inspector", clientName: null })).client,
    ).toBeUndefined();
  });

  it("accepts an https logo and normalises it", () => {
    expect(toMcpConnectionRow(connection({ icon: "https://mcp-use.com/logo.png" })).logo).toBe(
      "https://mcp-use.com/logo.png",
    );
  });

  it("refuses a logo that is not https", () => {
    expect(toMcpConnectionRow(connection({ icon: "http://mcp-use.com/logo.png" })).logo).toBeNull();
    expect(toMcpConnectionRow(connection({ icon: "data:image/png;base64,AAAA" })).logo).toBeNull();
    expect(toMcpConnectionRow(connection({ icon: "javascript:alert(1)" })).logo).toBeNull();
    expect(toMcpConnectionRow(connection({ icon: "not a url" })).logo).toBeNull();
    expect(toMcpConnectionRow(connection({ icon: null })).logo).toBeNull();
  });
});

describe("connectionSubtitle", () => {
  it("leads with last use once the client has called a tool", () => {
    expect(connectionSubtitle({ connectedLabel: "3 days ago", lastUsedLabel: "2 hours ago" })).toBe(
      "Last used 2 hours ago",
    );
  });

  it("falls back to the connection date when it has never been used", () => {
    expect(connectionSubtitle({ connectedLabel: "3 days ago", lastUsedLabel: null })).toBe(
      "Connected 3 days ago",
    );
  });

  it("never joins two facts with a separator", () => {
    const subtitles = [
      connectionSubtitle({ connectedLabel: "3 days ago", lastUsedLabel: "2 hours ago" }),
      connectionSubtitle({ connectedLabel: "3 days ago", lastUsedLabel: null }),
    ];

    expect(subtitles.every((subtitle) => !subtitle.includes("·"))).toBe(true);
  });
});
