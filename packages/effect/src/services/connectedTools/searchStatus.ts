import type {
  ConnectorToolkitStatus,
  ConnectSuggestion,
} from "@reintersect/database/agentTranscript";
import type { ConnectorToolHit } from "./catalogIndex";
import type {
  ComposioToolkitConnection,
  HealthByToolkit,
  McpRunnableConnector,
  RunnableScope,
  ToolkitHealth,
} from "./catalogTypes";
import type { SuggestionCandidate } from "./searchRank";
import { Array, Match, Option, pipe } from "effect";
import { publicToolkitSlug } from "#schema/integrations";

const HEALTHY: ToolkitHealth = { user: true, workspace: true };

const NO_AUTH_MESSAGE = "No sign-in needed.";

const RECONNECT_MESSAGE =
  "Ask the member to reconnect it with createConnection before using these tools.";

const healthyMessage = Match.type<ComposioToolkitConnection["authType"]>().pipe(
  Match.when("user", () => "Connected with the member's own account."),
  Match.when("workspace", () => "Connected for the whole workspace."),
  Match.when(
    "both",
    () =>
      'Connected with both the member\'s own account and the workspace. Pass auth: "user" or auth: "workspace" on each ExecuteConnectorTools item for this app.',
  ),
  Match.exhaustive,
);

const scopesOf = (connection: ComposioToolkitConnection) =>
  Array.getSomes([
    Option.map(connection.personalAccountId, () => "user" as const),
    Option.map(connection.workspaceAccountId, () => "workspace" as const),
  ]);

const SCOPE_LABEL = { user: "The member's own connection", workspace: "The workspace connection" };

const unhealthyMessage = (
  failing: ReadonlyArray<"user" | "workspace">,
  working: ReadonlyArray<"user" | "workspace">,
) => {
  const failures = Array.join(
    Array.map(failing, (scope) => `${SCOPE_LABEL[scope]} stopped working in the last hour.`),
    " ",
  );

  return Option.match(Array.head(working), {
    onNone: () => `${failures} ${RECONNECT_MESSAGE}`,
    onSome: (scope) =>
      `${failures} Pass auth: "${scope}" to use the working connection, or ask the member to reconnect.`,
  });
};

const composioStatus = (
  connection: ComposioToolkitConnection,
  health: ToolkitHealth,
): ConnectorToolkitStatus => {
  const [working, failing] = Array.partition(scopesOf(connection), (scope) => !health[scope]);

  return {
    toolkit: publicToolkitSlug(connection.toolkit),
    source: "composio",
    has_active_connection: true,
    auth_type: connection.authType,
    healthy: failing.length === 0,
    status_message:
      failing.length === 0
        ? healthyMessage(connection.authType)
        : unhealthyMessage(failing, working),
  };
};

const mcpStatus = (connector: McpRunnableConnector): ConnectorToolkitStatus => ({
  toolkit: connector.slug,
  source: "mcp",
  has_active_connection: connector.connected,
  healthy: true,
  status_message: connector.connected
    ? "Connected."
    : "The member hasn't connected this app yet. Running one of its tools asks them to connect it.",
});

export interface ToolkitStatusesOptions {
  readonly hits: ReadonlyArray<ConnectorToolHit>;
  readonly scope: RunnableScope;
  readonly health: HealthByToolkit;
}

export const toolkitStatuses = ({ hits, scope, health }: ToolkitStatusesOptions) =>
  pipe(
    Array.dedupeWith(
      hits,
      (left, right) => left.source === right.source && left.toolkit === right.toolkit,
    ),
    Array.filterMap((hit) =>
      hit.source === "mcp"
        ? Option.map(
            Array.findFirst(scope.mcp, (connector) => connector.connectorId === hit.connectorId),
            mcpStatus,
          )
        : Option.some(
            Option.match(Option.fromNullable(scope.composio.get(hit.toolkit)), {
              onNone: (): ConnectorToolkitStatus => ({
                toolkit: publicToolkitSlug(hit.toolkit),
                source: "composio",
                has_active_connection: true,
                healthy: true,
                status_message: NO_AUTH_MESSAGE,
              }),
              onSome: (connection) =>
                composioStatus(connection, health.get(connection.toolkit) ?? HEALTHY),
            }),
          ),
    ),
  );

export const connectSuggestions = (candidates: ReadonlyArray<SuggestionCandidate>) =>
  Array.map(candidates, ({ toolkit, name }): ConnectSuggestion => {
    const slug = publicToolkitSlug(toolkit);

    return {
      toolkit: slug,
      source: "composio",
      name,
      reason: `${name} isn't connected. Call createConnection with toolkitSlug "${slug}" to ask the member to connect it.`,
    };
  });
