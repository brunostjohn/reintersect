import type { ConversationPanel } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ActivityIndicator, View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { SheetActionButton } from "@/components/native/SheetHeader";
import { NewTabMenu } from "./NewTabMenu";
import { PanelEmptyState } from "./PanelEmptyState";
import { PanelErrorState } from "./PanelStates";
import { PanelTabStrip } from "./PanelTabStrip";
import { panelTabKind } from "./panelTabKinds";

interface ConversationPanelSheetProps {
  panel: ConversationPanel;
  title: string;
}

const PanelBody = ({ panel }: { panel: ConversationPanel }) => {
  if (panel.tabsState === "error") return <PanelErrorState onRetry={panel.retry} />;
  if (panel.tabsState === "loading")
    return (
      <View className="flex-1 items-center justify-center pb-16">
        <ActivityIndicator />
      </View>
    );
  if (panel.tabs.length === 0) return <PanelEmptyState panel={panel} />;

  return (
    <>
      <PanelTabStrip panel={panel} />
      {panel.tabs.map((tab) => {
        const definition = panelTabKind(tab.kind);
        const selected = tab.id === panel.activeTabId;

        if (definition === undefined) return null;

        return (
          <View
            key={tab.id}
            accessibilityElementsHidden={!selected}
            importantForAccessibility={selected ? "auto" : "no-hide-descendants"}
            className="flex-1"
            style={{ display: selected ? "flex" : "none" }}
          >
            <definition.Tab tab={tab} panel={panel} active={panel.open && selected} />
          </View>
        );
      })}
    </>
  );
};

export const ConversationPanelSheet = ({ panel, title }: ConversationPanelSheetProps) => (
  <GlassSheet
    open={panel.open}
    onClose={() => panel.setOpen(false)}
    detents={["medium", "large"]}
    testID="conversationPanel"
  >
    <View className="flex-1">
      <View className="flex-row items-center gap-2 px-4 pb-2">
        <SheetActionButton
          kind="cancel"
          action={{ label: m.agents_panel_close(), onPress: () => panel.setOpen(false) }}
        />
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          className="flex-1 text-center font-semibold text-[17px] leading-[22px]"
        >
          {title}
        </Text>
        <NewTabMenu panel={panel} />
      </View>
      <PanelBody panel={panel} />
    </View>
  </GlassSheet>
);
