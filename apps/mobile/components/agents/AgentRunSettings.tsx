import type { ConversationType } from "@reintersect/database/browser";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { AgentMenuOptions } from "@/components/agents/AgentPicker";
import type { ModelMenuStatus, ModelProvider } from "@/components/models/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { AGENT_KIND_MENU_ICONS, agentMenuItems } from "@/components/agents/AgentPicker";
import { reasoningEffortLabel } from "@/components/agents/agentConversationMeta";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { MODEL_PICKER_CLASSES, StatusTrigger } from "@/components/models/ModelPicker";
import {
  effortMenuItems,
  MODEL_PROVIDER_MENU_ICONS,
  modelMenuItems,
  reverseForBottomAnchor,
} from "@/components/models/modelMenuItems";
import { modelLeafLabel } from "@/components/models/modelMenuTree";
import { Icon } from "@/components/native/Icon";
import { PRESENCE_FAST_MS, presenceFadeIn } from "@/components/native/presenceMotion";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { agentKindName } from "@/lib/agents/agentKind";

export interface AgentRunSettingsProps {
  agent: ConversationType;
  agents?: Omit<AgentMenuOptions, "selected">;
  status: ModelMenuStatus;
  models: readonly ModelDetails[];
  model: ModelDetails | undefined;
  provider?: ModelProvider | null;
  fallbackLabel?: string;
  efforts: readonly ReasoningEffort[];
  effort: ReasoningEffort | undefined;
  onSelectModel: (model: ModelDetails) => void;
  onSelectEffort: (effort: ReasoningEffort) => void;
  onRetry: () => void;
}

export const AgentRunSettings = ({
  agent,
  agents,
  status,
  models,
  model,
  provider,
  fallbackLabel,
  efforts,
  effort,
  onSelectModel,
  onSelectEffort,
  onRetry,
}: AgentRunSettingsProps) => {
  const noun = useAgentNoun();
  const reduceMotion = useReducedMotion();
  const [readyAtMount] = useState(status === "ready");

  if (status !== "ready")
    return <StatusTrigger status={status} appearance="chip" onRetry={onRetry} />;
  if (models.length === 0) return null;

  const agentName = agentKindName(agent);
  const brand = model?.provider ?? provider ?? undefined;
  const modelLabel = model ? modelLeafLabel(model) : (fallbackLabel ?? m.agents_model_menu_label());
  const effortLabel = efforts.length > 0 && effort ? reasoningEffortLabel(effort) : undefined;
  const items: NativeMenuItem[] = [
    ...(agents
      ? [
          {
            label: noun.title,
            subtitle: agentName,
            icon: AGENT_KIND_MENU_ICONS[agent],
            submenu: agentMenuItems({ ...agents, selected: agent }),
          },
        ]
      : []),
    {
      label: m.agents_run_settings_model(),
      subtitle: modelLabel,
      icon: brand && MODEL_PROVIDER_MENU_ICONS[brand],
      submenu: modelMenuItems({ models, selected: model, onSelectModel }),
    },
    ...(effortLabel
      ? [
          {
            label: m.agents_reasoning_effort_label(),
            inline: true,
            submenu: effortMenuItems({ efforts, selected: effort, onSelect: onSelectEffort }),
          },
        ]
      : []),
  ];

  return (
    <NativeDropdown
      label={m.agents_run_settings_label({ noun: noun.title })}
      items={reverseForBottomAnchor(items)}
    >
      <Animated.View
        testID="agentRunSettings"
        entering={readyAtMount ? undefined : presenceFadeIn(reduceMotion, PRESENCE_FAST_MS)}
        accessibilityRole="button"
        accessibilityLabel={m.agents_run_settings_label({ noun: noun.title })}
        accessibilityValue={{
          text: [agentName, modelLabel, effortLabel].filter(Boolean).join(", "),
        }}
        className={MODEL_PICKER_CLASSES.chip}
      >
        {brand ? <BrandLogo name={MODEL_PROVIDER_BRANDS[brand]} size={14} /> : null}
        <Text numberOfLines={1} className="shrink font-medium text-[15px] text-foreground">
          {modelLabel}
        </Text>
        {effortLabel ? (
          <>
            <View className="size-1 rounded-full bg-muted-foreground/60" />
            <Text numberOfLines={1} className="shrink-0 text-[15px] text-muted-foreground">
              {effortLabel}
            </Text>
          </>
        ) : null}
        <Icon icon={ChevronDown} size={13} tone="secondary" />
      </Animated.View>
    </NativeDropdown>
  );
};
