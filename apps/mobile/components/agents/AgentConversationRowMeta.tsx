import type { ModelProvider } from "@reintersect/database";
import type { ConversationType } from "@reintersect/database/browser";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AgentKindChip } from "@/components/agents/AgentKindChip";
import {
  formatAgentModelName,
  reasoningEffortLabel,
} from "@/components/agents/agentConversationMeta";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";

interface MetaChipProps {
  shrink?: boolean;
  children: ReactNode;
}

const MetaChip = ({ shrink = false, children }: MetaChipProps) => (
  <View
    className={cn(
      "flex-row items-center gap-1 rounded border border-muted-foreground/20 px-1.5 py-0.5",
      shrink ? "min-w-0 shrink" : "shrink-0",
    )}
  >
    {children}
  </View>
);

const MetaChipText = ({ children }: { children: string }) => (
  <Text numberOfLines={1} className="shrink text-[11px] text-muted-foreground leading-[13px]">
    {children}
  </Text>
);

interface RowMetaFacts {
  conversationType: ConversationType;
  modelProvider: ModelProvider | null;
  modelId: string | null;
  reasoningEffort: ReasoningEffort | null;
  messageCount: number;
}

export const AgentConversationRowMeta = ({ conversation }: { conversation: RowMetaFacts }) => {
  const brand =
    conversation.conversationType === "reintersect" && conversation.modelProvider !== null
      ? MODEL_PROVIDER_BRANDS[conversation.modelProvider]
      : undefined;
  const modelName = formatAgentModelName(conversation.modelId);

  return (
    <View className="min-w-0 flex-1 flex-row items-center gap-1 overflow-hidden">
      <AgentKindChip agent={conversation.conversationType} />
      {brand || modelName ? (
        <MetaChip shrink>
          {brand ? <BrandLogo name={brand} size={12} tone="secondary" /> : null}
          {modelName ? <MetaChipText>{modelName}</MetaChipText> : null}
        </MetaChip>
      ) : null}
      {conversation.reasoningEffort ? (
        <MetaChip>
          <MetaChipText>{reasoningEffortLabel(conversation.reasoningEffort)}</MetaChipText>
        </MetaChip>
      ) : null}
      {conversation.messageCount > 0 ? (
        <MetaChip shrink>
          <MetaChipText>
            {m.common_counts_messages({ count: conversation.messageCount })}
          </MetaChipText>
        </MetaChip>
      ) : null}
    </View>
  );
};
