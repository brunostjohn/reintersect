import type { ReactNode } from "react";
import type { ExecuteKickoffModel } from "@/lib/agents/executeKickoff";
import { ReasoningEffort } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { Option, Schema } from "effect";
import { View } from "react-native";
import { AgentKindChip } from "@/components/agents/AgentKindChip";
import {
  formatAgentModelName,
  reasoningEffortLabel,
} from "@/components/agents/agentConversationMeta";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";

const decodeEffort = Schema.decodeUnknownOption(ReasoningEffort);

const providerBrand = (provider: string | null) =>
  provider === "AnthropicClaudeCode" || provider === "OpenAICodex"
    ? MODEL_PROVIDER_BRANDS[provider]
    : undefined;

interface ChipProps {
  children: ReactNode;
}

const Chip = ({ children }: ChipProps) => (
  <View className="min-w-0 shrink flex-row items-center gap-1 rounded border border-muted-foreground/20 px-1.5 py-0.5">
    {children}
  </View>
);

const ChipText = ({ children }: ChipProps) => (
  <Text numberOfLines={1} className="text-[11px] text-muted-foreground leading-[13px]">
    {children}
  </Text>
);

interface AgentKickoffModelChipsProps {
  model: ExecuteKickoffModel;
}

export const AgentKickoffModelChips = ({ model }: AgentKickoffModelChipsProps) => {
  const brand =
    model.conversationType === "reintersect" ? providerBrand(model.modelProvider) : undefined;
  const modelName = formatAgentModelName(model.modelId);
  const effort = Option.getOrUndefined(decodeEffort(model.reasoningEffort));

  return (
    <View className="mt-2 min-w-0 flex-row flex-wrap items-center gap-1">
      <AgentKindChip agent={model.conversationType} />
      {brand || modelName ? (
        <Chip>
          {brand ? <BrandLogo name={brand} size={12} tone="secondary" /> : null}
          {modelName ? <ChipText>{modelName}</ChipText> : null}
        </Chip>
      ) : null}
      {effort ? (
        <Chip>
          <ChipText>{reasoningEffortLabel(effort)}</ChipText>
        </Chip>
      ) : null}
    </View>
  );
};
