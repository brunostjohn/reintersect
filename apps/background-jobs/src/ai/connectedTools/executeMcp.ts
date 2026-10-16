import type { ConnectorExecuteItem } from "@reintersect/database/agentTranscript";
import type { McpToolInvocation, McpToolOutput, McpToolRef } from "@reintersect/effect/services";
import type { McpInputToolOutput } from "#ai/tools/integrations/mcpInput";
import type { ExecuteItemContext, LoadedMcpConnector, McpItemOptions } from "./executeTypes";
import { ConnectedToolExecuteCatalog } from "@reintersect/effect/services";
import { Array, Effect, identity, Option, Stream } from "effect";
import { mcpOutputsWithInput } from "#ai/tools/integrations/mcpInput";
import { settleMcpToolCall } from "#ai/tools/integrations/mcpSettle";
import { EXECUTE_ITEM_TIMEOUT } from "./executeConstants";
import { queuedItem } from "./executeEnvelope";
import { gatedMcpItems } from "./executeMcpApproval";
import { mcpOutputItem, mcpToolGoneItem } from "./executeMcpOutput";

const mcpOutputs = ({ context, agentTool }: McpItemOptions) => {
  const { options } = context.run;

  const call = (invocation: McpToolInvocation) =>
    agentTool.call({ ...invocation, timeout: EXECUTE_ITEM_TIMEOUT }).pipe(
      Effect.timeoutTo({
        duration: EXECUTE_ITEM_TIMEOUT,
        onSuccess: identity,
        onTimeout: (): McpToolOutput => ({
          status: "failed",
          connectorId: agentTool.connectorId,
          reason: "timeout",
        }),
      }),
    );

  const first = call({ arguments: context.input.arguments });

  return Option.match(context.run.inputTurn, {
    onNone: () => Stream.fromEffect<McpInputToolOutput, never, never>(first),
    onSome: (turn) =>
      Stream.unwrap(
        Effect.map(first, (output) =>
          mcpOutputsWithInput({
            turn,
            tool: { connectorName: agentTool.connectorName, toolName: agentTool.toolName, call },
            input: context.input.arguments,
            toolCallId: options.toolCallId,
            first: output,
          }),
        ),
      ),
  }).pipe(
    Stream.tap((output) =>
      output.status === "input-requested"
        ? Effect.void
        : settleMcpToolCall({
            user: options.actor,
            agentTool,
            mode: options.mode,
            agentKind: options.agentKind,
            conversationId: Option.fromNullable(options.conversationId),
            toolCallId: options.toolCallId,
            itemIndex: Option.some(context.index),
            output,
          }),
    ),
  );
};

const mcpItemStates = (options: McpItemOptions) =>
  Stream.concat(
    Stream.make<Array<ConnectorExecuteItem>>({ ...options.item, status: "running" }),
    Stream.mapEffect(mcpOutputs(options), (output) => mcpOutputItem(options, output)),
  );

const loadedItemStream = (
  context: ExecuteItemContext,
  ref: McpToolRef,
  connector: LoadedMcpConnector,
) => {
  const item: ConnectorExecuteItem = {
    index: context.index,
    tool_slug: ref.slug,
    source: "mcp",
    toolkit: connector.slug,
    toolkitName: connector.name,
    connector: { id: connector.id, name: connector.name },
    status: "running",
  };

  return Option.match(
    Array.findFirst(
      connector.tools,
      ({ key, toolName }) => key === ref.slug || toolName === ref.toolName,
    ),
    {
      onNone: () =>
        Stream.fromEffect(
          Effect.gen(function* () {
            const catalog = yield* ConnectedToolExecuteCatalog;

            yield* catalog.removeTool(ref);

            return yield* mcpToolGoneItem(context, item);
          }),
        ),
      onSome: (agentTool) =>
        gatedMcpItems({
          context,
          ref,
          agentTool,
          item,
          run: mcpItemStates({ context, ref, agentTool, item }),
        }),
    },
  );
};

export const mcpItemStream = (context: ExecuteItemContext, ref: McpToolRef) =>
  Stream.unwrap(
    Effect.map(
      context.run.mcpConnector(ref.connectorId),
      Option.match({
        onNone: () =>
          Stream.fromEffect(
            mcpToolGoneItem(context, {
              ...queuedItem(context.index, ref.slug),
              toolkitName: ref.connectorName,
              connector: { id: ref.connectorId, name: ref.connectorName },
            }),
          ),
        onSome: (connector) => loadedItemStream(context, ref, connector),
      }),
    ),
  );
