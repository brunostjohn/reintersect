import type { ConversationType } from "@reintersect/database/browser";
import type { IconTone } from "@/components/native/Icon";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { BrandLogo, type BrandName } from "@/components/brand/BrandLogo";
import { agentKindName } from "@/lib/agents/agentKind";

const AGENT_KIND_BRANDS = {
  reintersect: "reintersect",
  claudeCode: "claude",
  codex: "openai",
} as const satisfies Record<ConversationType, BrandName>;

interface AgentKindIconProps {
  kind: ConversationType;
  size?: number;
  tone?: IconTone;
}

export const AgentKindIcon = ({ kind, size = 16, tone = "label" }: AgentKindIconProps) => (
  <BrandLogo name={AGENT_KIND_BRANDS[kind]} size={size} tone={tone} />
);

interface AgentKindChipProps {
  agent: ConversationType;
  iconOnly?: boolean;
}

export const AgentKindChip = ({ agent, iconOnly = false }: AgentKindChipProps) => {
  if (agent === "reintersect") return null;
  const name = agentKindName(agent);

  return (
    <View
      testID={`agentKindChip-${agent}`}
      accessible
      accessibilityLabel={name}
      className="shrink-0 flex-row items-center gap-1 rounded border border-muted-foreground/20 px-1.5 py-0.5"
    >
      <AgentKindIcon kind={agent} size={12} tone="secondary" />
      {iconOnly ? null : (
        <Text numberOfLines={1} className="text-[11px] text-muted-foreground leading-[13px]">
          {name}
        </Text>
      )}
    </View>
  );
};
