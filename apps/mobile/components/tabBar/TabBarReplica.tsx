import type { TabBarItem } from "@/components/tabBar/types";
import type { TabEntryId } from "@/lib/tabBar/types";
import { Search } from "lucide-react-native";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { menuHasBadge } from "@/components/tabBar/menuModel";
import { TabBarRow } from "@/components/tabBar/TabBarRow";
import { restTabSlot, tabSlotWidth } from "@/components/tabBar/tabSlotGeometry";
import { useTheme } from "@/hooks/useTheme";
import { TAB_BAR_HEIGHT } from "@/lib/tabBar/geometry";

const SEARCH_GLYPH_SIZE = 22;

const styles = StyleSheet.create({
  search: {
    alignItems: "center",
    height: TAB_BAR_HEIGHT,
    justifyContent: "center",
    width: TAB_BAR_HEIGHT,
  },
});

const ignore = () => undefined;

export interface TabBarRowReplicaProps {
  readonly bar: ReadonlyArray<TabEntryId>;
  readonly itemsById: ReadonlyMap<TabEntryId, TabBarItem>;
  readonly menuItems: ReadonlyArray<TabBarItem>;
  readonly currentId: TabEntryId | undefined;
  readonly returnId: TabEntryId;
  readonly withReturn: boolean;
  readonly width: number;
}

export const TabBarRowReplica = ({
  bar,
  itemsById,
  menuItems,
  currentId,
  returnId,
  withReturn,
  width,
}: TabBarRowReplicaProps) => {
  const index = restTabSlot({ bar, currentId, open: false });
  const shown = withReturn && index >= 0;
  const position = useSharedValue(Math.max(index, 0));
  const presence = useSharedValue(Number(shown));
  const items = withReturn ? itemsById : new Map([...itemsById].filter(([id]) => id !== returnId));

  useEffect(() => {
    position.set(Math.max(index, 0));
    presence.set(Number(shown));
  }, [index, shown, position, presence]);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <TabBarRow
        bar={bar}
        itemsById={items}
        currentId={currentId}
        open={false}
        menuBadge={menuHasBadge(menuItems)}
        width={width}
        selection={{
          position,
          presence,
          slotWidth: tabSlotWidth({ width, slots: bar.length + 1 }),
          index,
        }}
        onPressItem={ignore}
        onPressInItem={ignore}
        onToggle={ignore}
      />
    </View>
  );
};

export const SearchButtonReplica = () => {
  const theme = useTheme();

  return (
    <View pointerEvents="none" style={styles.search}>
      <Icon icon={Search} size={SEARCH_GLYPH_SIZE} color={theme.foreground} />
    </View>
  );
};
