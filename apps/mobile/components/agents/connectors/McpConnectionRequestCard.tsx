import type { ClientTools } from "@reintersect/background-jobs/ai/clientTools";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useState } from "react";
import { View } from "react-native";
import { AgentPill } from "@/components/agents/AgentPill";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { showToast } from "@/lib/toast";
import { ConnectorMark } from "./ConnectorMark";
import { useMcpConnector } from "./useMcpConnectors";
import { useMcpConnectSession } from "./useMcpConnectSession";

const TRAILING_PUNCTUATION = /[.\s]+$/;

const CARD_MARK_SIZE = 36;

type CreateConnection = ClientTools["createConnection"];

export interface McpConnectionRequestCardProps {
  input: CreateConnection["input"];
  connectorId: string;
  requiredScope: string | undefined;
  conversationId: string;
  toolCallId: string;
  onCancel: (output: CreateConnection["output"]) => Promise<void>;
}

export const McpConnectionRequestCard = ({
  input,
  connectorId,
  requiredScope,
  conversationId,
  toolCallId,
  onCancel,
}: McpConnectionRequestCardProps) => {
  const noun = useAgentNoun();
  const session = useMcpConnectSession();
  const { connector, complete } = useMcpConnector(connectorId);
  const [cancelling, setCancelling] = useState(false);
  const missing = connector === undefined && complete;
  const connectorName = connector?.name ?? m.common_labels_an_app();
  const purpose = input.purpose.trim().replace(TRAILING_PUNCTUATION, "");

  const cancel = () => {
    if (cancelling) return;
    setCancelling(true);
    void onCancel({ connectorId, outcome: "cancelled" }).catch((error: unknown) => {
      captureException(error);
      setCancelling(false);
      showToast({ kind: "error", title: m.mobile_agent_client_tool_failed() });
    });
  };

  return (
    <View testID="mcpConnectionRequestCard" className="gap-3 p-4">
      <View className="flex-row items-center gap-3">
        <ConnectorMark source="mcp" iconUrl={connector?.iconUrl} size={CARD_MARK_SIZE} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="font-medium text-[16px] leading-[21px]">
            {requiredScope === undefined
              ? m.agents_create_connection_title({
                  nounTitle: noun.title,
                  toolkitName: connectorName,
                })
              : m.mcp_connectors_agent_grant_title({ nounTitle: noun.title, connectorName })}
          </Text>
          <Text className="text-[15px] text-muted-foreground leading-[20px]">
            {purpose
              ? m.mobile_agent_connection_purpose({
                  purpose: `${purpose.charAt(0).toLowerCase()}${purpose.slice(1)}`,
                })
              : m.mobile_agent_connection_purpose_fallback({ toolkitName: connectorName })}
          </Text>
        </View>
      </View>
      {requiredScope === undefined || missing ? null : (
        <View className="gap-1.5">
          <Text className="text-footnote text-muted-foreground">
            {m.mcp_connectors_agent_grant_scope({ connectorName })}
          </Text>
          <Text
            numberOfLines={1}
            className="self-start rounded-md bg-muted px-1.5 py-0.5 font-[Menlo] text-caption1 text-foreground"
          >
            {requiredScope}
          </Text>
        </View>
      )}
      {missing ? (
        <Text accessibilityRole="text" className="text-footnote text-muted-foreground">
          {m.mcp_connectors_not_found()}
        </Text>
      ) : null}
      <View className="flex-row items-center gap-2">
        {missing ? null : (
          <AgentPill
            testID="mcpConnectionConnect"
            tone="primary"
            disabled={session.opening || cancelling}
            label={
              requiredScope === undefined
                ? m.common_actions_connect()
                : m.mcp_connectors_agent_grant_action()
            }
            onPress={() =>
              session.open(
                { connectorId, requiredScope, turn: { conversationId, toolCallId } },
                connectorName,
              )
            }
          />
        )}
        <AgentPill
          testID="mcpConnectionCancel"
          label={m.common_actions_cancel()}
          disabled={cancelling}
          onPress={cancel}
        />
      </View>
    </View>
  );
};
