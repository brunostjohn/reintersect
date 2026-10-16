import type { ConnectorExecuteConnection } from "@reintersect/database/agentTranscript";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Array, Predicate } from "effect";
import { View } from "react-native";
import { AgentPill } from "@/components/agents/AgentPill";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMcpConnectSession } from "./useMcpConnectSession";

export const useMcpConnectionNeeded = (connection: ConnectorExecuteConnection | undefined) => {
  const [rows, details] = useQuery(
    connection === undefined ? undefined : queries.mcpConnections.mine({}),
  );

  if (connection === undefined || details?.type !== "complete") return false;
  if (connection.requiredScope !== undefined) return true;

  return !Array.some(
    rows ?? [],
    ({ connectorId, refreshFailedAt }) =>
      connectorId === connection.connectorId && Predicate.isNullable(refreshFailedAt),
  );
};

export interface ConnectorConnectCardProps {
  connection: ConnectorExecuteConnection;
  connectorName: string;
  mark: ReactNode;
}

export const ConnectorConnectCard = ({
  connection,
  connectorName,
  mark,
}: ConnectorConnectCardProps) => {
  const noun = useAgentNoun();
  const session = useMcpConnectSession();
  const { requiredScope } = connection;

  return (
    <View testID="connectorConnectCard" className="gap-3 rounded-2xl bg-muted/40 p-3">
      <View className="flex-row items-center gap-2.5">
        {mark}
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="font-medium text-foreground text-subhead">
            {requiredScope === undefined
              ? m.agents_create_connection_title({
                  nounTitle: noun.title,
                  toolkitName: connectorName,
                })
              : m.mcp_connectors_agent_grant_title({ nounTitle: noun.title, connectorName })}
          </Text>
          <Text className="text-footnote text-muted-foreground">
            {m.mobile_agent_connection_purpose_fallback({ toolkitName: connectorName })}
          </Text>
        </View>
      </View>
      {requiredScope === undefined ? null : (
        <View className="gap-1.5">
          <Text className="text-footnote text-muted-foreground">
            {m.mcp_connectors_agent_grant_scope({ connectorName })}
          </Text>
          <Text
            numberOfLines={1}
            className="self-start rounded-md bg-background/60 px-1.5 py-0.5 font-[Menlo] text-caption1 text-foreground"
          >
            {requiredScope}
          </Text>
        </View>
      )}
      <View className="flex-row items-center">
        <AgentPill
          testID="connectorConnect"
          tone="primary"
          disabled={session.opening}
          label={
            requiredScope === undefined
              ? m.common_actions_connect()
              : m.mcp_connectors_agent_grant_action()
          }
          onPress={() => session.open(connection, connectorName)}
        />
      </View>
    </View>
  );
};
