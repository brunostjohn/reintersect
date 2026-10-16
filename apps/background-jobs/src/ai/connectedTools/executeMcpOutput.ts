import type { ConnectorExecuteItem } from "@reintersect/database/agentTranscript";
import type { McpInputToolOutput } from "#ai/tools/integrations/mcpInput";
import type { ExecuteItemContext, McpItemOptions } from "./executeTypes";
import {
  ConnectedToolExecuteCatalog,
  modelOutputOf,
  toolGoneMessage,
} from "@reintersect/effect/services";
import { Effect, Match, String } from "effect";
import { mcpConnectionRequiredText, mcpScopeRequiredText } from "#ai/tools/integrations/mcpSettle";
import { failedResponse, settledItem, timedOutResponse } from "./executeEnvelope";

const MCP_TOOL_ERROR_TEXT = "The tool reported an error. Its message is in the output.";

export const mcpToolGoneItem = (context: ExecuteItemContext, item: ConnectorExecuteItem) =>
  Effect.gen(function* () {
    const catalog = yield* ConnectedToolExecuteCatalog;

    const didYouMean = yield* catalog.suggest(item.tool_slug, context.run.catalogActor);

    return settledItem({
      item,
      status: "failed",
      response: failedResponse(toolGoneMessage(didYouMean), { did_you_mean: didYouMean }),
    });
  });

export const mcpOutputItem = (
  { context, ref, agentTool, item }: McpItemOptions,
  output: McpInputToolOutput,
) =>
  Match.value(output).pipe(
    Match.when({ status: "input-requested" }, (input) =>
      Effect.succeed<ConnectorExecuteItem>({ ...item, status: "input-requested", input }),
    ),
    Match.when({ status: "completed" }, ({ isError, text, truncated, structuredContent }) =>
      Effect.succeed(
        settledItem({
          item,
          status: isError ? "failed" : "succeeded",
          response: {
            successful: !isError,
            data: {
              text,
              ...(structuredContent === undefined ? {} : { structuredContent }),
              ...(truncated ? { textTruncated: true } : {}),
            },
            error: isError ? MCP_TOOL_ERROR_TEXT : null,
          },
        }),
      ),
    ),
    Match.when({ status: "connection-required" }, ({ connectorId }) =>
      Effect.succeed(
        settledItem({
          item: { ...item, connection: { connectorId } },
          status: "connection-required",
          response: failedResponse(mcpConnectionRequiredText(connectorId)),
        }),
      ),
    ),
    Match.when({ status: "scope-required" }, ({ connectorId, requiredScope }) =>
      Effect.succeed(
        settledItem({
          item: {
            ...item,
            connection: {
              connectorId,
              ...(String.isNonEmpty(requiredScope) ? { requiredScope } : {}),
            },
          },
          status: "connection-required",
          response: failedResponse(mcpScopeRequiredText(connectorId, requiredScope)),
        }),
      ),
    ),
    Match.when({ status: "failed", reason: "timeout" }, () =>
      Effect.succeed(
        settledItem({
          item,
          status: "timed-out",
          response: timedOutResponse({ readOnly: ref.readOnly, appName: agentTool.connectorName }),
        }),
      ),
    ),
    Match.when({ status: "failed", reason: "tool-not-found" }, () =>
      mcpToolGoneItem(context, item),
    ),
    Match.orElse((other) =>
      Effect.succeed(
        settledItem({
          item,
          status: "failed",
          response: failedResponse(modelOutputOf(other, agentTool.connectorName).value),
        }),
      ),
    ),
  );
