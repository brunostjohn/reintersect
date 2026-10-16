import type { TurnUser } from "#ai/agentTurnContext";
import { WorkspaceIntegrations } from "@reintersect/effect/services";
import { Duration, Effect, Option } from "effect";
import { refreshIntegrations } from "#ai/agentTurnContext";
import { CONNECTED_TOOL_NAMES, makeConnectedTools } from "#ai/connectedTools/index";
import { integrationsEnabled } from "#ai/tools/integrations/flag";

export const CONNECTIONS_LOAD_TIMEOUT = Duration.seconds(4);

export const CIRCLE_AGENT_CONNECTION_TOOL_NAMES = CONNECTED_TOOL_NAMES;

interface LoadCircleAgentConnectionsOptions {
  readonly user: TurnUser;
  readonly connectedCircle: boolean;
}

const refreshConnections = ({ user, connectedCircle }: LoadCircleAgentConnectionsOptions) =>
  Effect.if(connectedCircle, {
    onTrue: () =>
      Effect.flatMap(WorkspaceIntegrations, (workspaceIntegrations) =>
        workspaceIntegrations.ensureFreshForOrg({ orgId: user.orgId }),
      ).pipe(Effect.asVoid),
    onFalse: () => refreshIntegrations(user),
  });

export const loadCircleAgentConnections = Effect.fn("circleAgent.loadConnections")(function* ({
  user,
  connectedCircle,
}: LoadCircleAgentConnectionsOptions) {
  return yield* refreshConnections({ user, connectedCircle }).pipe(
    Effect.timeout(CONNECTIONS_LOAD_TIMEOUT),
    Effect.zipRight(integrationsEnabled(user)),
    Effect.flatMap((mcpConnectors) =>
      makeConnectedTools({
        actor: user,
        agentKind: "circle_agent",
        conversationId: Option.none(),
        codingToolsActive: true,
        host: "agent",
        mode: "unattended",
        personalConnections: !connectedCircle,
        mcpConnectors,
      }),
    ),
    Effect.asSome,
    Effect.catchAll((error) =>
      Effect.logWarning("Continuing the circle agent turn without connections", {
        memberId: user.memberId,
        organizationId: user.orgId,
        connectedCircle,
        errorTag: error._tag,
      }).pipe(Effect.as(Option.none())),
    ),
  );
});
