import type { SharedValue } from "react-native-reanimated";
import type { TabBarItem } from "@/components/tabBar/types";
import type { TabEntryId } from "@/lib/tabBar/types";
import { m } from "@reintersect/copy/messages";
import { ChevronDown, ChevronsUpDown } from "lucide-react-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { sameWithin } from "@/components/lists/rowEquality";
import { BadgePresence } from "@/components/native/BadgePresence";
import { Icon } from "@/components/native/Icon";
import { TabBarBadge, TabItemGlyph } from "@/components/tabBar/TabItemGlyph";
import { TabSelectionCapsule } from "@/components/tabBar/TabSelectionCapsule";
import { useTheme } from "@/hooks/useTheme";
import { TAB_BAR_HEIGHT } from "@/lib/tabBar/geometry";

const SLOT_CLASS = "h-full flex-1 items-center justify-center active:opacity-60";
const ITEM_DEPTH = 2;

const sameItem = sameWithin(ITEM_DEPTH);

interface TabBarSlotProps {
  readonly item: TabBarItem;
  readonly current: boolean;
  readonly highlighted: boolean;
  readonly onPress: (item: TabBarItem) => void;
  readonly onPressIn: (item: TabBarItem) => void;
}

const sameSlotProps = (prev: TabBarSlotProps, next: TabBarSlotProps) =>
  prev.current === next.current &&
  prev.highlighted === next.highlighted &&
  prev.onPress === next.onPress &&
  prev.onPressIn === next.onPressIn &&
  sameItem(prev.item, next.item);

const TabBarSlotView = ({ item, current, highlighted, onPress, onPressIn }: TabBarSlotProps) => {
  const theme = useTheme();

  return (
    <Pressable
      testID={item.testID}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: current }}
      accessibilityValue={item.badge ? { text: item.badge } : undefined}
      onPress={() => onPress(item)}
      onPressIn={() => onPressIn(item)}
      className={SLOT_CLASS}
    >
      <View>
        <TabItemGlyph
          visual={item.visual}
          color={highlighted ? theme.foreground : theme.mutedForeground}
          size="bar"
        />
        <BadgePresence shown={Boolean(item.badge)} className="absolute -top-1.5 left-3.5">
          <TabBarBadge label={item.badge ?? ""} />
        </BadgePresence>
      </View>
    </Pressable>
  );
};

const TabBarSlot = memo(TabBarSlotView, sameSlotProps);

export interface TabBarSelection {
  readonly position: SharedValue<number>;
  readonly presence: SharedValue<number>;
  readonly slotWidth: number;
  readonly index: number;
}

export interface TabBarRowProps {
  readonly bar: ReadonlyArray<TabEntryId>;
  readonly itemsById: ReadonlyMap<TabEntryId, TabBarItem>;
  readonly currentId: TabEntryId | undefined;
  readonly open: boolean;
  readonly menuBadge: boolean;
  readonly width: number;
  readonly selection: TabBarSelection;
  readonly onPressItem: (item: TabBarItem) => void;
  readonly onPressInItem: (item: TabBarItem) => void;
  readonly onToggle: () => void;
}

export const TabBarRow = ({
  bar,
  itemsById,
  currentId,
  open,
  menuBadge,
  width,
  selection,
  onPressItem,
  onPressInItem,
  onToggle,
}: TabBarRowProps) => {
  const theme = useTheme();
  const handleLit = selection.index === bar.length;

  return (
    <View
      accessibilityRole="tablist"
      className="flex-row items-center px-1.5"
      style={{ height: TAB_BAR_HEIGHT, width }}
    >
      <TabSelectionCapsule
        position={selection.position}
        presence={selection.presence}
        slotWidth={selection.slotWidth}
      />
      {bar.map((id, index) => {
        const item = itemsById.get(id);
        if (!item) return <View key={id} className="flex-1" />;
        return (
          <TabBarSlot
            key={id}
            item={item}
            current={!open && item.id === currentId}
            highlighted={index === selection.index}
            onPress={onPressItem}
            onPressIn={onPressInItem}
          />
        );
      })}
      <Pressable
        testID="tab-more"
        accessibilityRole="button"
        accessibilityLabel={m.mobile_settings_tab_bar_more()}
        accessibilityHint={m.mobile_settings_tab_bar_more_hint()}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        className={SLOT_CLASS}
      >
        <View>
          <Icon
            icon={open ? ChevronDown : ChevronsUpDown}
            size={24}
            color={handleLit ? theme.foreground : theme.mutedForeground}
          />
          <BadgePresence shown={menuBadge && !open} className="absolute -top-0.5 -right-0.5">
            <View className="size-2 rounded-full" style={{ backgroundColor: theme.brand }} />
          </BadgePresence>
        </View>
      </Pressable>
    </View>
  );
};
