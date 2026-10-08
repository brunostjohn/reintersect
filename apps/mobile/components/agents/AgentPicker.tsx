import type { ConversationType } from "@reintersect/database/browser";
import type { NativeMenuItem } from "@/components/native/types";
import type { AgentAvailabilityByKind, HarnessKind } from "@/lib/agents/agentKind";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { ChevronsUpDown } from "lucide-react-native";
import { View } from "react-native";
import { AgentKindIcon } from "@/components/agents/AgentKindChip";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { MODEL_PICKER_CLASSES } from "@/components/models/ModelPicker";
import { reverseForBottomAnchor } from "@/components/models/modelMenuItems";
import { Icon } from "@/components/native/Icon";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { AGENT_KINDS, agentKindName, HARNESS_KINDS } from "@/lib/agents/agentKind";

export const AGENT_KIND_MENU_ICONS = {
  reintersect: "brand-reintersect",
  claudeCode: "brand-claude",
  codex: "brand-openai",
} as const satisfies Record<ConversationType, NativeIconName>;

export interface AgentMenuOptions {
  selected: ConversationType;
  availability: AgentAvailabilityByKind;
  onSelect: (kind: ConversationType) => void;
  onConnect: (kind: HarnessKind) => void;
}

export interface AgentPickerProps extends AgentMenuOptions {
  appearance?: "chip" | "field";
}

export const agentMenuItems = ({
  selected,
  availability,
  onSelect,
  onConnect,
}: AgentMenuOptions): NativeMenuItem[] => {
  const ready = Array.filter(AGENT_KINDS, (kind) => availability[kind] === "ready");
  const missing = Array.filter(HARNESS_KINDS, (kind) => availability[kind] !== "ready");
  const readyItems = ready.map((kind) => ({
    label: agentKindName(kind),
    icon: AGENT_KIND_MENU_ICONS[kind],
    checked: kind === selected,
    onPress: () => {
      if (kind !== selected) onSelect(kind);
    },
  }));
  const connectItems = missing.map((kind) => ({
    label: agentKindName(kind),
    subtitle:
      availability[kind] === "reconnect"
        ? m.common_actions_reconnect()
        : m.common_actions_connect(),
    icon: AGENT_KIND_MENU_ICONS[kind],
    muted: true,
    onPress: () => onConnect(kind),
  }));

  return [
    { label: "", inline: true, submenu: readyItems },
    ...(connectItems.length > 0 ? [{ label: "", inline: true, submenu: connectItems }] : []),
  ];
};

export const AgentPicker = ({ appearance = "chip", ...options }: AgentPickerProps) => {
  const noun = useAgentNoun();
  const name = agentKindName(options.selected);
  const items = agentMenuItems(options);
  const field = appearance === "field";

  return (
    <NativeDropdown
      label={m.agents_agent_menu_label({ noun: noun.indefinite })}
      items={field ? items : reverseForBottomAnchor(items)}
    >
      <View
        testID="agentKindMenu"
        accessibilityRole="button"
        accessibilityLabel={m.agents_agent_menu_trigger_label({ noun: noun.title, agent: name })}
        className={
          field
            ? MODEL_PICKER_CLASSES.field
            : "size-8 items-center justify-center rounded-full active:bg-accent"
        }
      >
        <AgentKindIcon kind={options.selected} size={16} />
        {field ? (
          <>
            <Text
              numberOfLines={1}
              className="min-w-0 flex-1 font-sans text-[16px] text-foreground"
            >
              {name}
            </Text>
            <Icon icon={ChevronsUpDown} size={16} tone="secondary" />
          </>
        ) : null}
      </View>
    </NativeDropdown>
  );
};
