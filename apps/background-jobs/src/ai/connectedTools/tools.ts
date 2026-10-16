import type { ConnectedToolExecuteServices } from "./toolsExecute";
import type { ConnectedToolSearchServices } from "./toolsSearch";
import type { ConnectedToolsTurn } from "./toolsTypes";
import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { connectedToolDescriptions } from "./toolsDescriptions";
import { executeConnectorToolsTool } from "./toolsExecute";
import { getConnectorToolSchemasTool, searchConnectorToolsTool } from "./toolsSearch";

const SEARCH_CONNECTOR_TOOLS = CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS;

const GET_CONNECTOR_TOOL_SCHEMAS = CONNECTOR_TOOL_NAMES.COMPOSIO_GET_TOOL_SCHEMAS;

const EXECUTE_CONNECTOR_TOOLS = CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL;

export const CONNECTED_TOOL_NAMES: ReadonlyArray<string> = [
  SEARCH_CONNECTOR_TOOLS,
  GET_CONNECTOR_TOOL_SCHEMAS,
  EXECUTE_CONNECTOR_TOOLS,
];

type ConnectedToolServices = ConnectedToolSearchServices | ConnectedToolExecuteServices;

export const makeConnectedTools = Effect.fn("ai.connectedTools.make")(function* (
  turn: ConnectedToolsTurn,
) {
  const runtime = yield* Effect.runtime<ConnectedToolServices>();

  const descriptions = connectedToolDescriptions(turn);

  return {
    [SEARCH_CONNECTOR_TOOLS]: searchConnectorToolsTool({
      turn,
      runtime,
      description: descriptions.search,
    }),
    [GET_CONNECTOR_TOOL_SCHEMAS]: getConnectorToolSchemasTool({
      turn,
      runtime,
      description: descriptions.schemas,
    }),
    [EXECUTE_CONNECTOR_TOOLS]: executeConnectorToolsTool({
      turn,
      runtime,
      description: descriptions.execute,
    }),
  };
});
