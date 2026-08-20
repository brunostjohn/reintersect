import type { CallToolResult } from "@effect/ai/McpSchema";
import type { JsonRpcMessage, McpPrincipal } from "#mcp/types";
import { captureException } from "@sentry/bun";
import { Effect, Option } from "effect";

declare const COMMIT_SHORT_SHA: string;

const MCP_SERVER_VERSION =
  typeof COMMIT_SHORT_SHA === "undefined" ? "unspecified" : COMMIT_SHORT_SHA;

const MCP_SENTRY_COMMON = {
  "sentry.op": "mcp.server",
  "sentry.origin": "auto.function.mcp_server",
  "sentry.source": "route",
  "mcp.server.name": "Reintersect",
  "mcp.server.version": MCP_SERVER_VERSION,
  "mcp.transport": "http",
  "network.transport": "tcp",
  "network.protocol.version": "2.0",
};

export const toolCallSpanAttributes = (toolName: string) => ({
  ...MCP_SENTRY_COMMON,
  "mcp.method.name": "tools/call",
  "mcp.tool.name": toolName,
});

export const toolArgumentSpanAttributes = (args: Record<string, unknown>) => {
  const names = Object.keys(args).sort();

  return {
    "mcp.request.argument_count": names.length,
    "mcp.request.argument_names": names.join(","),
  };
};

export const principalSpanAttributes = (principal: McpPrincipal) => ({
  ...(principal.sessionId ? { "mcp.session.id": principal.sessionId } : {}),
  ...(principal.protocolVersion ? { "mcp.protocol.version": principal.protocolVersion } : {}),
  ...(principal.clientName ? { "mcp.client.name": principal.clientName } : {}),
  ...(principal.clientVersion ? { "mcp.client.version": principal.clientVersion } : {}),
});

export const toolResultSpanAttributes = (result: CallToolResult) => ({
  "mcp.tool.result.is_error": result.isError ?? false,
  "mcp.tool.result.content_count": result.content.length,
});

export const captureToolDefect = (toolName: string, defect: unknown) =>
  Effect.try(() =>
    captureException(defect, {
      mechanism: {
        type: "auto.ai.mcp_server",
        handled: false,
        data: { tool_name: toolName },
      },
    }),
  ).pipe(Effect.ignore);

export const withMcpRequestSpan =
  (messages: ReadonlyArray<JsonRpcMessage>, principal: McpPrincipal) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) => {
    const message = messages.length === 1 ? messages[0] : undefined;
    const method = message?.method;

    if (message === undefined || method === undefined || method === "tools/call") {
      return effect;
    }

    const requestId = Option.fromNullable(message.id).pipe(Option.map(String));

    return Effect.withSpan(effect, method, {
      kind: "server",
      attributes: {
        ...MCP_SENTRY_COMMON,
        ...principalSpanAttributes(principal),
        "mcp.method.name": method,
        ...(Option.isSome(requestId) ? { "mcp.request.id": requestId.value } : {}),
      },
    });
  };
