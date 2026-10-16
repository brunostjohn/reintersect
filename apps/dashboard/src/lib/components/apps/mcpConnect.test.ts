import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  mcpConnectFailureLine,
  mcpConnectHref,
  mcpConnectLandingOf,
  mcpConnectReturnPath,
  withoutMcpConnectParams,
} from "./mcpConnect";

describe("mcpConnectHref", () => {
  it("carries the turn so the server can resume it after the callback", () => {
    const href = new URL(
      mcpConnectHref({
        connectorId: "connector-1",
        scope: "issues:write",
        turn: { conversationId: "chat-1", toolCallId: "call-1" },
        returnTo: "/agents/chat-1?tab=files#end",
      }),
    );

    expect(href.pathname).toBe("/integrations/mcp/connect");
    expect(Object.fromEntries(href.searchParams)).toEqual({
      connectorId: "connector-1",
      scope: "issues:write",
      conversationId: "chat-1",
      toolCallId: "call-1",
      returnTo: "/agents/chat-1?tab=files&connector=connector-1#end",
    });
  });

  it("leaves the scope and turn out when the settings page asks to connect", () => {
    const href = new URL(
      mcpConnectHref({
        connectorId: "connector-1",
        returnTo: "/settings/workspace/integrations/mcp/connector-1",
      }),
    );

    expect(Object.fromEntries(href.searchParams)).toEqual({
      connectorId: "connector-1",
      returnTo: "/settings/workspace/integrations/mcp/connector-1?connector=connector-1",
    });
  });
});

describe("landing", () => {
  it("recognises a connected landing for this connector only", () => {
    const params = new URLSearchParams({ mcpConnect: "connected", connector: "connector-1" });

    expect(mcpConnectLandingOf(params, "connector-1")).toEqual(Option.some({ kind: "connected" }));
    expect(Option.isNone(mcpConnectLandingOf(params, "connector-2"))).toBe(true);
  });

  it("reads a failed landing with its reason for this connector only", () => {
    const params = new URLSearchParams({
      connector: "connector-1",
      mcpConnect: "failed",
      reason: "access-denied",
    });

    expect(mcpConnectLandingOf(params, "connector-1")).toEqual(
      Option.some({ kind: "failed", reason: "access-denied" }),
    );
    expect(Option.isNone(mcpConnectLandingOf(params, "connector-2"))).toBe(true);
    expect(Option.isNone(mcpConnectLandingOf(new URLSearchParams(), "connector-1"))).toBe(true);
  });

  it("ignores a failed landing that names no connector", () => {
    const params = new URLSearchParams({ mcpConnect: "failed", reason: "access-denied" });

    expect(Option.isNone(mcpConnectLandingOf(params, "connector-1"))).toBe(true);
  });

  it("strips the landing params from the return path and the current url", () => {
    const url = new URL(
      "https://app.reintersect.com/agents/chat-1?tab=files&mcpConnect=failed&reason=state-invalid#end",
    );

    expect(mcpConnectReturnPath(url)).toBe("/agents/chat-1?tab=files#end");
    expect(withoutMcpConnectParams(url).search).toBe("?tab=files");
  });
});

describe("mcpConnectFailureLine", () => {
  it("explains known reasons and falls back calmly", () => {
    expect(mcpConnectFailureLine("access-denied")).toBe(
      "You declined the request, so nothing was connected.",
    );
    expect(mcpConnectFailureLine("session-mismatch")).toBe(
      "The sign-in link expired or was opened somewhere else.",
    );
    expect(mcpConnectFailureLine(null)).toBe("Couldn't connect your account.");
    expect(mcpConnectFailureLine("brand-new-reason")).toBe("Couldn't connect your account.");
  });
});
