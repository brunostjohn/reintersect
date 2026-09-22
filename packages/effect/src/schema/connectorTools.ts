import { HashSet, Option, Record } from "effect";

export const CONNECTOR_TOOL_NAMES = {
  COMPOSIO_SEARCH_TOOLS: "SearchConnectorTools",
  COMPOSIO_MULTI_EXECUTE_TOOL: "ExecuteConnectorTools",
  COMPOSIO_GET_TOOL_SCHEMAS: "GetConnectorToolSchemas",
  COMPOSIO_REMOTE_WORKBENCH: "ConnectorWorkbench",
  COMPOSIO_REMOTE_BASH_TOOL: "ConnectorWorkbenchShell",
  COMPOSIO_MANAGE_CONNECTIONS: "ManageConnections",
  COMPOSIO_WAIT_FOR_CONNECTIONS: "WaitForConnections",
} as const;

export type ConnectorToolNames = typeof CONNECTOR_TOOL_NAMES;
export type ConnectorToolSlug = keyof ConnectorToolNames;
export type ConnectorToolName = ConnectorToolNames[ConnectorToolSlug];

export const publicConnectorToolName = (slug: string) =>
  Record.get<string, ConnectorToolName>(CONNECTOR_TOOL_NAMES, slug).pipe(
    Option.getOrElse((): string => slug),
  );

const CONNECTOR_TOOL_NAME_SET = HashSet.fromIterable<string>(Record.values(CONNECTOR_TOOL_NAMES));

export const isConnectorToolName = (name: string) => HashSet.has(CONNECTOR_TOOL_NAME_SET, name);
