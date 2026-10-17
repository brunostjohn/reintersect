import type { EditorStep } from "@/components/tabBar/TabBarEditorList";
import type { TabBarLayoutState } from "@/components/tabBar/useTabBarLayout";
import type { EditorRowId } from "@/lib/tabBar/layout";
import type { TabEntryId } from "@/lib/tabBar/types";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { AccessibilityInfo, ScrollView, View } from "react-native";
import { NativeSheet } from "@/components/native/NativeSheet";
import { TabBarEditorList } from "@/components/tabBar/TabBarEditorList";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";
import {
  EDITOR_SEPARATOR,
  editorOrder,
  editorSlot,
  entryKind,
  layoutFromEditorOrder,
  stepEditorRow,
} from "@/lib/tabBar/layout";

type MoveVia = "drag" | "accessibility";

export interface TabBarEditorSheetProps {
  readonly visible: boolean;
  readonly layout: TabBarLayoutState;
  readonly onClose: () => void;
}

export const TabBarEditorSheet = ({ visible, layout, onClose }: TabBarEditorSheetProps) => {
  const order = editorOrder(layout.resolved).filter(
    (id) => id === EDITOR_SEPARATOR || layout.itemsById.has(id),
  );

  const commit = (id: TabEntryId, next: ReadonlyArray<EditorRowId>, via: MoveVia) => {
    const parsed = layoutFromEditorOrder(next);
    if (Option.isNone(parsed)) return false;

    layout.save(parsed.value);
    const item = entryKind(id);
    const from = editorSlot(order, id);
    const to = editorSlot(next, id);
    if (item) {
      captureMobileEvent("tab_bar_item_moved", {
        item,
        from_section: from.section,
        to_section: to.section,
        from_position: from.position + 1,
        to_position: to.position + 1,
        via,
      });
    }
    return true;
  };

  const step = (id: TabEntryId, direction: EditorStep) => {
    if (commit(id, stepEditorRow(order, id, direction), "accessibility")) return;
    haptics.warning();
    AccessibilityInfo.announceForAccessibility(m.mobile_settings_tab_bar_rules());
  };

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={m.mobile_settings_tab_bar_edit()}
      confirm={{
        label: m.common_actions_done(),
        onPress: onClose,
        testID: "tabBarEditorDone",
        variant: "plain",
      }}
    >
      <ScrollView testID="tabBarEditor" contentContainerClassName="pt-4 pb-12">
        <Text
          accessibilityRole="header"
          className="mx-4 mb-2 font-semibold text-muted-foreground text-xs uppercase tracking-[0.3px]"
        >
          {m.mobile_settings_tab_bar_in_bar()}
        </Text>
        <TabBarEditorList
          order={order}
          itemsById={layout.itemsById}
          onCommit={(id, next) => commit(id, next, "drag")}
          onStep={step}
        />
        <Text className="mx-4 mt-4 text-[13px] text-muted-foreground leading-[18px]">
          {m.mobile_settings_tab_bar_rules()}
        </Text>
        <View className="mt-6 items-start px-2">
          <Button
            testID="tabBarEditorReset"
            variant="ghost"
            disabled={layout.isDefault}
            onPress={() => {
              haptics.tap();
              layout.reset();
            }}
          >
            <Text>{m.mobile_settings_tab_bar_reset()}</Text>
          </Button>
        </View>
      </ScrollView>
    </NativeSheet>
  );
};
