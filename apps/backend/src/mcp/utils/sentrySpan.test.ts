import type { JsonRpcMessage, McpPrincipal } from "#mcp/types";
import { CallToolResult } from "@effect/ai/McpSchema";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import {
  principalSpanAttributes,
  toolCallSpanAttributes,
  toolResultSpanAttributes,
  withMcpRequestSpan,
} from "#mcp/utils/sentrySpan";

const principal: McpPrincipal = {
  userId: "user_1",
  clientId: "client_1",
  clientName: "claude-code",
  clientVersion: "2.1.0",
  sessionId: "ses_1",
  tokenId: "token_1",
  scopes: "openid",
  protocolVersion: "2025-06-18",
  clientUserAgent: null,
  vendorClient: null,
  apiKeyAccess: null,
  allowedTools: null,
  workspace: { userId: "user_1", memberId: "member_1", orgId: "org_1" },
};

const spanOf = (messages: ReadonlyArray<JsonRpcMessage>) =>
  Effect.currentSpan.pipe(
    Effect.map(Option.some),
    Effect.orElseSucceed(() => Option.none()),
    withMcpRequestSpan(messages, principal),
  );

describe("MCP Sentry spans", () => {
  it("names tool spans the way the Sentry MCP dashboard expects", () => {
    expect(toolCallSpanAttributes("GetCircles")).toMatchObject({
      "sentry.op": "mcp.server",
      "sentry.origin": "auto.function.mcp_server",
      "mcp.method.name": "tools/call",
      "mcp.tool.name": "GetCircles",
      "mcp.transport": "http",
      "mcp.server.name": "Reintersect",
    });
  });

  it("reports the session and client identity of the caller", () => {
    expect(principalSpanAttributes(principal)).toEqual({
      "mcp.session.id": "ses_1",
      "mcp.protocol.version": "2025-06-18",
      "mcp.client.name": "claude-code",
      "mcp.client.version": "2.1.0",
    });
  });

  it("reports tool failures through the result attributes", () => {
    const result = new CallToolResult({
      isError: true,
      content: [{ type: "text", text: "nope" }],
    });

    expect(toolResultSpanAttributes(result)).toEqual({
      "mcp.tool.result.is_error": true,
      "mcp.tool.result.content_count": 1,
    });
  });

  it.effect("wraps single non-tool requests in a method span", () =>
    Effect.gen(function* () {
      const span = yield* spanOf([{ id: 1, method: "tools/list" }]);

      expect(Option.isSome(span)).toBe(true);
      expect(Option.getOrThrow(span).name).toBe("tools/list");
    }),
  );

  it.effect("leaves tool calls to the tool span and skips batches", () =>
    Effect.gen(function* () {
      const toolCall = yield* spanOf([{ id: 1, method: "tools/call" }]);
      const batch = yield* spanOf([
        { id: 1, method: "initialize" },
        { id: 2, method: "tools/list" },
      ]);

      expect(Option.isNone(toolCall)).toBe(true);
      expect(Option.isNone(batch)).toBe(true);
    }),
  );
});
