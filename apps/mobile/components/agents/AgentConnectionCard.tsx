import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ClientTools } from "@reintersect/background-jobs/ai/clientTools";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { AgentPill } from "@/components/agents/AgentPill";
import { McpConnectionRequestCard } from "@/components/agents/connectors/McpConnectionRequestCard";
import { ToolkitLogo } from "@/components/brand/ToolkitLogo";
import { useToolkitName } from "@/hooks/agents/useToolkitName";
import { useAgentNoun } from "@/hooks/useAgentNoun";

const TRAILING_PUNCTUATION = /[.\s]+$/;

type CreateConnectionPart = Extract<
  AgentUIMessage["parts"][number],
  { type: "tool-createConnection" }
>;

export interface AgentConnectionCardProps {
  part: CreateConnectionPart;
  conversationId: string;
  onCancel: (output: ClientTools["createConnection"]["output"]) => Promise<void>;
}

const AppConnectionCard = ({
  part,
  onCancel,
}: Omit<AgentConnectionCardProps, "conversationId">) => {
  const router = useRouter();
  const noun = useAgentNoun();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const toolkitSlug = part.input?.toolkitSlug;
  const toolkitName = useToolkitName(toolkitSlug ?? "");
  const purpose = part.input?.purpose?.trim().replace(TRAILING_PUNCTUATION, "");
  if (part.state !== "input-available" || !toolkitSlug) return null;

  const cancel = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await onCancel({ toolkitSlug, outcome: "cancelled" });
    } catch (error) {
      captureException(error);
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <View className="gap-3 p-4">
      <View className="flex-row items-start gap-3">
        <ToolkitLogo slug={toolkitSlug} size={36} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="font-medium text-[16px] leading-[21px]">
            {m.agents_create_connection_title({ nounTitle: noun.title, toolkitName })}
          </Text>
          <Text className="text-[15px] text-muted-foreground leading-[20px]">
            {purpose
              ? m.mobile_agent_connection_purpose({
                  purpose: `${purpose.charAt(0).toLowerCase()}${purpose.slice(1)}`,
                })
              : m.mobile_agent_connection_purpose_fallback({ toolkitName })}
          </Text>
        </View>
      </View>
      {failed ? (
        <Text accessibilityRole="alert" className="text-destructive text-footnote">
          {m.mobile_agent_client_tool_failed()}
        </Text>
      ) : null}
      <View className="flex-row items-center gap-2">
        <AgentPill
          tone="primary"
          label={m.common_actions_connect()}
          disabled={busy}
          onPress={() =>
            router.push({ pathname: "/settings/agents/connectors", params: { toolkitSlug } })
          }
        />
        <AgentPill
          label={m.common_actions_cancel()}
          disabled={busy}
          onPress={() => void cancel()}
        />
      </View>
    </View>
  );
};

export const AgentConnectionCard = ({
  part,
  conversationId,
  onCancel,
}: AgentConnectionCardProps) => {
  const connectorId = part.state === "input-available" ? part.input.connectorId : undefined;

  if (part.state !== "input-available" || connectorId === undefined)
    return <AppConnectionCard part={part} onCancel={onCancel} />;
  return (
    <McpConnectionRequestCard
      input={part.input}
      connectorId={connectorId}
      requiredScope={part.input.scope}
      conversationId={conversationId}
      toolCallId={part.toolCallId}
      onCancel={onCancel}
    />
  );
};
