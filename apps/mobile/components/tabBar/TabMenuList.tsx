import type { View as RNView, ScrollView } from "react-native";
import type { AnimatedRef, SharedValue } from "react-native-reanimated";
import type { TabMenuRowModel } from "@/components/tabBar/types";
import type { TabEntryId } from "@/lib/tabBar/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Check, Pencil } from "lucide-react-native";
import { Fragment, memo } from "react";
import { Pressable, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { sameWithin } from "@/components/lists/rowEquality";
import { BadgePresence } from "@/components/native/BadgePresence";
import { Icon } from "@/components/native/Icon";
import { startsGroup, TAB_MENU_SEPARATOR_HEIGHT } from "@/components/tabBar/menuLayout";
import { TabBarBadge, TabItemGlyph } from "@/components/tabBar/TabItemGlyph";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { TAB_MENU_PADDING, TAB_MENU_ROW_HEIGHT } from "@/lib/tabBar/geometry";
import { hslWithAlpha } from "@/lib/theme";

const HIGHLIGHT_ALPHA = { dark: 0.12, light: 0.07 };
const ROW_RADIUS = 14;
const ROW_MODEL_DEPTH = 3;

const sameRowModel = sameWithin(ROW_MODEL_DEPTH);

interface TabMenuRowProps {
  readonly row: TabMenuRowModel;
  readonly index: number;
  readonly current: boolean;
  readonly highlight: SharedValue<number>;
  readonly onPress: (index: number) => void;
  readonly onPressIn: (index: number) => void;
}

const sameTabMenuRowProps = (prev: TabMenuRowProps, next: TabMenuRowProps) =>
  prev.index === next.index &&
  prev.current === next.current &&
  prev.highlight === next.highlight &&
  prev.onPress === next.onPress &&
  prev.onPressIn === next.onPressIn &&
  sameRowModel(prev.row, next.row);

const TabMenuRowView = ({
  row,
  index,
  current,
  highlight,
  onPress,
  onPressIn,
}: TabMenuRowProps) => {
  const theme = useTheme();
  const scheme = useResolvedScheme();
  const highlightColor = hslWithAlpha(theme.foreground, HIGHLIGHT_ALPHA[scheme]);
  const highlightStyle = useAnimatedStyle(() => ({
    backgroundColor: highlight.value === index ? highlightColor : "transparent",
  }));
  const item = row.type === "item" ? row.item : undefined;
  const label = item?.label ?? m.mobile_settings_tab_bar_edit();

  return (
    <Animated.View
      style={[{ borderRadius: ROW_RADIUS, height: TAB_MENU_ROW_HEIGHT }, highlightStyle]}
    >
      <Pressable
        testID={item ? `${item.testID}-menu` : "tab-menu-edit"}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: current }}
        accessibilityValue={item?.badge ? { text: item.badge } : undefined}
        onPress={() => onPress(index)}
        onPressIn={() => onPressIn(index)}
        className="h-full flex-row items-center gap-3 rounded-[14px] px-3 active:bg-foreground/[0.08]"
      >
        <View className="w-6 items-center">
          {item ? (
            <TabItemGlyph visual={item.visual} color={theme.foreground} size="menu" />
          ) : (
            <Icon icon={Pencil} size={18} color={theme.mutedForeground} />
          )}
        </View>
        <Text
          numberOfLines={1}
          className={cn("flex-1 text-[15px]", item ? "text-foreground" : "text-muted-foreground")}
        >
          {label}
        </Text>
        <BadgePresence shown={Boolean(item?.badge)}>
          <TabBarBadge label={item?.badge ?? ""} />
        </BadgePresence>
        {current ? <Icon icon={Check} size={16} color={theme.foreground} /> : null}
      </Pressable>
    </Animated.View>
  );
};

const TabMenuRow = memo(TabMenuRowView, sameTabMenuRowProps);

const MenuSeparator = () => (
  <View className="justify-center px-3" style={{ height: TAB_MENU_SEPARATOR_HEIGHT }}>
    <View className="h-px bg-border" />
  </View>
);

export interface TabMenuListProps {
  readonly rows: ReadonlyArray<TabMenuRowModel>;
  readonly currentId: TabEntryId | undefined;
  readonly height: number;
  readonly contentHeight: number;
  readonly highlight: SharedValue<number>;
  readonly contentRef: AnimatedRef<RNView>;
  readonly viewportRef: AnimatedRef<ScrollView>;
  readonly onPressRow: (index: number) => void;
  readonly onPressInRow: (index: number) => void;
}

export const TabMenuList = ({
  rows,
  currentId,
  height,
  contentHeight,
  highlight,
  contentRef,
  viewportRef,
  onPressRow,
  onPressInRow,
}: TabMenuListProps) => (
  <Animated.ScrollView
    ref={viewportRef}
    testID="tabBarMenu"
    style={{ height }}
    contentContainerStyle={{ padding: TAB_MENU_PADDING }}
    contentInsetAdjustmentBehavior="never"
    scrollEnabled={contentHeight > height}
    showsVerticalScrollIndicator={false}
    bounces={false}
  >
    <Animated.View ref={contentRef}>
      {rows.map((row, index) => (
        <Fragment key={row.type === "item" ? row.item.id : "edit"}>
          {startsGroup(row) ? <MenuSeparator /> : null}
          <TabMenuRow
            row={row}
            index={index}
            current={row.type === "item" && row.item.id === currentId}
            highlight={highlight}
            onPress={onPressRow}
            onPressIn={onPressInRow}
          />
        </Fragment>
      ))}
    </Animated.View>
  </Animated.ScrollView>
);
