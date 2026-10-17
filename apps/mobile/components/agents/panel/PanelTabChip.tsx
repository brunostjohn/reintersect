import type { NativeMenuItem } from "@/components/native/types";
import type { ConversationPanel, PanelTabRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { X } from "lucide-react-native";
import { Alert, Pressable, View } from "react-native";
import { AgentSpinner } from "@/components/agents/AgentMessageParts";
import { CAN_PROMPT_RENAME } from "@/components/agents/agentConversationActions";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { WordFitText } from "@/components/WordFitText";
import { haptics } from "@/lib/haptics";
import { panelTabKind } from "./panelTabKinds";

const CLOSE_HIT_SLOP = { top: 8, bottom: 8, left: 4, right: 8 };

interface PanelTabChipProps {
  tab: PanelTabRow;
  panel: ConversationPanel;
}

const promptRename = (panel: ConversationPanel, tab: PanelTabRow) =>
  Alert.prompt(
    m.common_actions_rename(),
    undefined,
    [
      { text: m.common_actions_cancel(), style: "cancel" },
      {
        text: m.common_actions_save(),
        isPreferred: true,
        onPress: (value?: string) => panel.renameTab(tab.id, value ?? ""),
      },
    ],
    "plain-text",
    tab.title,
  );

const tabMenu = (panel: ConversationPanel, tab: PanelTabRow): NativeMenuItem[] => [
  {
    label: "",
    inline: true,
    submenu: [
      ...(CAN_PROMPT_RENAME
        ? [
            {
              label: m.common_actions_rename(),
              icon: "pencil" as const,
              onPress: () => promptRename(panel, tab),
            },
          ]
        : []),
      {
        label: m.agents_panel_move_left(),
        icon: "arrow-left",
        disabled: !panel.canMove(tab.id, "left"),
        onPress: () => panel.move(tab.id, "left"),
      },
      {
        label: m.agents_panel_move_right(),
        icon: "arrow-right",
        disabled: !panel.canMove(tab.id, "right"),
        onPress: () => panel.move(tab.id, "right"),
      },
    ],
  },
  {
    label: "",
    inline: true,
    submenu: [
      { label: m.common_actions_close(), icon: "x", onPress: () => panel.closeTab(tab.id) },
      {
        label: m.agents_panel_close_others(),
        icon: "square-x",
        disabled: !panel.tabs.some(({ id }) => id !== tab.id),
        onPress: () => panel.closeOthers(tab.id),
      },
    ],
  },
];

export const PanelTabChip = ({ tab, panel }: PanelTabChipProps) => {
  const definition = panelTabKind(tab.kind);
  const active = panel.activeTabId === tab.id;

  if (definition === undefined) return null;

  return (
    <NativeContextMenu items={tabMenu(panel, tab)} title={tab.title} previewRadius={8}>
      <Pressable
        testID={`panelTab-${tab.kind}`}
        accessibilityRole="tab"
        accessibilityLabel={tab.title}
        accessibilityState={{ selected: active }}
        accessibilityActions={[
          { name: "close", label: m.agents_panel_close_tab({ title: tab.title }) },
        ]}
        onAccessibilityAction={() => panel.closeTab(tab.id)}
        onPress={() => {
          haptics.select();
          panel.activate(tab.id);
        }}
        className={cn(
          "h-8 min-w-[120px] max-w-[200px] flex-row items-center gap-1.5 rounded-md pr-8 pl-2.5",
          active ? "bg-foreground/[0.07]" : "active:bg-foreground/5",
        )}
      >
        {panel.isTabBusy(tab.id) ? (
          <AgentSpinner />
        ) : (
          <Icon icon={definition.icon} size={14} tone={active ? "label" : "secondary"} />
        )}
        <WordFitText
          text={tab.title}
          numberOfLines={1}
          containerClassName="min-w-0 shrink"
          className={cn(
            "text-[13px] leading-[18px]",
            active ? "text-foreground" : "text-muted-foreground",
          )}
        />
        <View className="absolute top-0 right-1 bottom-0 justify-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.agents_panel_close_tab({ title: tab.title })}
            hitSlop={CLOSE_HIT_SLOP}
            onPress={guardMenuPress(() => panel.closeTab(tab.id))}
            className="size-5 items-center justify-center rounded active:bg-muted"
          >
            <Icon icon={X} size={12} />
          </Pressable>
        </View>
      </Pressable>
    </NativeContextMenu>
  );
};
