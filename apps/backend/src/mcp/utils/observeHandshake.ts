import type { JsonRpcMessage, McpPrincipal } from "#mcp/types";
import { Array, Effect } from "effect";
import { McpAnalytics } from "#mcp/services/analytics";
import { FullToolkit } from "#mcp/toolkit";
import { captureCommon } from "#mcp/utils/captureCommon";
import { MISSING_CAPABILITY_TOOL_NAME } from "#mcp/utils/constants";

const MCP_TOOL_NAMES = [...Object.keys(FullToolkit.tools), MISSING_CAPABILITY_TOOL_NAME];

export const observeHandshake = Effect.fn("mcp.observeHandshake")(function* (
  principal: McpPrincipal,
  messages: ReadonlyArray<JsonRpcMessage>,
) {
  const posthog = yield* McpAnalytics;

  const common = captureCommon(principal);

  yield* Effect.forEach(
    Array.filter(messages, (message) => message.method === "tools/list"),
    () => posthog.captureToolsList({ ...common, toolNames: MCP_TOOL_NAMES }),
  );

  yield* Effect.forEach(
    Array.filter(messages, (message) => message.method === "initialize"),
    ({ params }) => {
      const { clientInfo, protocolVersion, ...rest } = params ?? {};
      return posthog.captureInitialize({
        ...common,
        clientName: clientInfo?.name ?? principal.clientName ?? undefined,
        clientVersion: clientInfo?.version ?? principal.clientVersion ?? undefined,
        protocolVersion: clientInfo?.protocolVersion ?? protocolVersion ?? common.protocolVersion,
        parameters: { clientInfo, protocolVersion, ...rest },
      });
    },
  );
});
