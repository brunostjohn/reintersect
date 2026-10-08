import type { ConversationPanel } from "./types";
import { m } from "@reintersect/copy/messages";
import { Plus } from "lucide-react-native";
import { View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { SHEET_ACTION_SIZE } from "@/components/native/SheetHeader";

interface NewTabMenuProps {
  panel: ConversationPanel;
}

export const NewTabMenu = ({ panel }: NewTabMenuProps) => {
  const kinds = panel.menuKinds.filter(({ menu }) => !menu.requiresWrite || panel.canWrite);

  if (kinds.length === 0) return <View style={{ width: SHEET_ACTION_SIZE }} />;

  return (
    <NativeDropdown
      items={kinds.map(({ kind, nativeIcon, menu }) => ({
        label: menu.label(),
        icon: nativeIcon,
        disabled: !panel.canAdd(kind),
        onPress: () => menu.open(panel),
      }))}
    >
      <View
        testID="panelNewTab"
        accessible
        accessibilityRole="button"
        accessibilityLabel={m.agents_panel_new_tab()}
      >
        <GlassSurface radius={SHEET_ACTION_SIZE / 2}>
          <View
            className="items-center justify-center"
            style={{ height: SHEET_ACTION_SIZE, width: SHEET_ACTION_SIZE }}
          >
            <Icon icon={Plus} size={20} tone="label" />
          </View>
        </GlassSurface>
      </View>
    </NativeDropdown>
  );
};
