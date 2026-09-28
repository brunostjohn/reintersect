import { CONNECTOR_TOOL_NAMES } from "@reintersect/effect/schema";
import { Array, Duration, Effect, Option, Record } from "effect";
import { openComposioTools, refreshIntegrations, type TurnUser } from "#ai/agentTurnContext";

export const CONNECTIONS_LOAD_TIMEOUT = Duration.seconds(4);

export const CIRCLE_AGENT_CONNECTION_TOOL_NAMES: ReadonlyArray<string> = [
  CONNECTOR_TOOL_NAMES.COMPOSIO_SEARCH_TOOLS,
  CONNECTOR_TOOL_NAMES.COMPOSIO_MULTI_EXECUTE_TOOL,
];

interface LoadCircleAgentConnectionsOptions {
  readonly user: TurnUser;
}

export const loadCircleAgentConnections = Effect.fn("circleAgent.loadConnections")(function* ({
  user,
}: LoadCircleAgentConnectionsOptions) {
  const runtime = yield* Effect.runtime<never>();

  return yield* refreshIntegrations(user).pipe(
    Effect.flatMap((connectionFingerprint) =>
      openComposioTools({ blockGithubMutations: true, connectionFingerprint, runtime, user }),
    ),
    Effect.map(({ tools }) =>
      Option.some(
        Record.filter(tools, (_, name) => Array.contains(CIRCLE_AGENT_CONNECTION_TOOL_NAMES, name)),
      ),
    ),
    Effect.timeout(CONNECTIONS_LOAD_TIMEOUT),
    Effect.catchAll((error) =>
      Effect.logWarning("Continuing the circle agent turn without connections", {
        memberId: user.memberId,
        organizationId: user.orgId,
        errorTag: error._tag,
      }).pipe(Effect.as(Option.none())),
    ),
  );
});
