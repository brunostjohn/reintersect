import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  hostOf,
  mcpConnectionStateOf,
  mcpServerRowDetail,
  mcpServerTone,
  mcpSignInOf,
} from "./mcpServerStatus";

const SNAPSHOT_AT = Date.UTC(2026, 9, 3, 9, 0, 0);

const READ_ONLY = { readOnly: true, destructive: false };

const tool = (name: string, consented: typeof READ_ONLY | null = READ_ONLY) => ({
  name,
  inputSchema: { type: "object" },
  annotations: { readOnlyHint: true },
  consented,
  approval: "default",
});

const CONNECTOR = {
  url: "https://mcp.linear.app/mcp",
  status: "Active" as const,
  toolSnapshot: [tool("search"), tool("list")],
  toolSnapshotAt: SNAPSHOT_AT,
  allowlist: ["search"],
};

const CONNECTION = { refreshFailedAt: null };

describe("hostOf", () => {
  it("reads the host and keeps unparseable input as it is", () => {
    expect(hostOf("https://mcp.linear.app/mcp")).toBe("mcp.linear.app");
    expect(hostOf("not a url")).toBe("not a url");
  });
});

describe("mcpConnectionStateOf", () => {
  it("separates no connection, a live one and an expired one", () => {
    expect(mcpConnectionStateOf(undefined)).toBe("none");
    expect(mcpConnectionStateOf(CONNECTION)).toBe("connected");
    expect(mcpConnectionStateOf({ ...CONNECTION, refreshFailedAt: SNAPSHOT_AT })).toBe("expired");
  });
});

describe("mcpServerRowDetail", () => {
  it("counts the tools that are on", () => {
    expect(mcpServerRowDetail(CONNECTOR)).toBe("mcp.linear.app · 1 of 2 tools on");
  });

  it("says when the server is off or has no tools yet", () => {
    expect(mcpServerRowDetail({ ...CONNECTOR, status: "Disabled" })).toBe("mcp.linear.app · Off");
    expect(mcpServerRowDetail({ ...CONNECTOR, toolSnapshotAt: null })).toBe(
      "mcp.linear.app · No tools yet",
    );
  });

  it("asks for a review when tools changed", () => {
    const changed = {
      ...CONNECTOR,
      status: "AwaitingReconsent" as const,
      toolSnapshot: [tool("search", null), tool("list", null)],
    };

    expect(mcpServerRowDetail(changed)).toBe("mcp.linear.app · 2 tools need review");
    expect(mcpServerTone(changed)).toBe("warning");
    expect(mcpServerTone(CONNECTOR)).toBe("neutral");
  });
});

describe("mcpSignInOf", () => {
  it("names where members sign in and flags a domain other than the server's", () => {
    expect(
      mcpSignInOf({ url: "https://mcp.linear.app/mcp", issuer: "https://linear.app" }),
    ).toEqual(Option.some({ host: "linear.app", elsewhere: false }));
    expect(
      mcpSignInOf({ url: "https://mcp.linear-app.com/mcp", issuer: "https://linear.app" }),
    ).toEqual(Option.some({ host: "linear.app", elsewhere: true }));
    expect(mcpSignInOf({ url: "https://hubble.dev/mcp", issuer: null })).toEqual(Option.none());
  });
});
