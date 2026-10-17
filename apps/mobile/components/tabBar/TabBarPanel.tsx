import type { TabRelease } from "@/components/tabBar/tabGestureMachine";
import type { SearchMorphView, TabBarItem } from "@/components/tabBar/types";
import type { TabEntryId } from "@/lib/tabBar/types";
import { m } from "@reintersect/copy/messages";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
  useCircleChatIntentById,
  useDmChatIntent,
} from "@/components/circleChat/useCircleChatIntent";
import { MorphGlass } from "@/components/tabBar/MorphGlass";
import { menuLayout, menuViewportHeight } from "@/components/tabBar/menuLayout";
import { menuHasBadge, menuRows } from "@/components/tabBar/menuModel";
import { PanelMorphContent } from "@/components/tabBar/PanelMorphContent";
import { SEARCH_ROW_FADE_END } from "@/components/tabBar/searchMorphFrames";
import { TabBarRow } from "@/components/tabBar/TabBarRow";
import { TabMenuList } from "@/components/tabBar/TabMenuList";
import { restTabSlot, tabSlotWidth } from "@/components/tabBar/tabSlotGeometry";
import { useTabBarGesture } from "@/components/tabBar/useTabBarGesture";
import { haptics } from "@/lib/haptics";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";
import { TAB_BAR_RADIUS } from "@/lib/tabBar/geometry";

const styles = StyleSheet.create({
  panel: { bottom: 0, left: 0, position: "absolute", right: 0 },
  slot: { flex: 1 },
});

interface PressedTab {
  readonly id: TabEntryId;
  readonly from: TabEntryId | undefined;
}

export interface TabBarPanelProps {
  readonly bar: ReadonlyArray<TabEntryId>;
  readonly itemsById: ReadonlyMap<TabEntryId, TabBarItem>;
  readonly menuItems: ReadonlyArray<TabBarItem>;
  readonly currentId: TabEntryId | undefined;
  readonly open: boolean;
  readonly menuSpace: number;
  readonly width: number;
  readonly returnId: TabEntryId;
  readonly fieldWidth: number;
  readonly morph: SearchMorphView;
  readonly snapSelection: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onNavigate: (item: TabBarItem) => void;
  readonly onEdit: () => void;
}

export const TabBarPanel = ({
  bar,
  itemsById,
  menuItems,
  currentId,
  open,
  menuSpace,
  width,
  returnId,
  fieldWidth,
  morph,
  snapSelection,
  onOpenChange,
  onNavigate,
  onEdit,
}: TabBarPanelProps) => {
  const rows = menuRows(menuItems);
  const menu = menuLayout(rows);
  const menuHeight = menuViewportHeight({
    contentHeight: menu.contentHeight,
    available: menuSpace,
  });
  const openHeight = useSharedValue(menuHeight);
  const slots = bar.length + 1;
  const slotWidth = tabSlotWidth({ width, slots });
  const { progress: morphed, content: morphContent, bar: from, toolbar: to } = morph;
  const preloadCircle = useCircleChatIntentById();
  const preloadDm = useDmChatIntent();
  const intent = usePrefetchIntent();

  const itemAt = (slot: number | undefined) => {
    const id = slot === undefined ? undefined : bar[slot];

    return id === undefined ? undefined : itemsById.get(id);
  };

  const preloadItem = (item: TabBarItem | undefined) => {
    if (item?.teamId !== undefined) preloadCircle(item.teamId);
    if (item?.visual.type === "person") preloadDm(item.visual.memberId);
    if (item?.visual.type === "agent") {
      intent(agentConversationPrefetchJob({ conversationId: item.visual.conversationId }));
    }
  };

  const preloadRow = (index: number) => {
    const row = rows[index];
    if (row?.type === "item") preloadItem(row.item);
  };

  const [pressed, setPressed] = useState<PressedTab>();
  const pressedSlot =
    pressed !== undefined && pressed.from === currentId ? bar.indexOf(pressed.id) : -1;

  const pressItem = (item: TabBarItem) => {
    onOpenChange(false);
    haptics.tap();
    if (item.target.type !== "tab" || !bar.includes(item.id)) {
      onNavigate(item);
      return;
    }
    setPressed({ id: item.id, from: currentId });
    requestAnimationFrame(() => onNavigate(item));
  };

  const select = (index: number) => {
    const row = rows[index];
    if (row?.type === "item") {
      pressItem(row.item);
      return;
    }
    if (!row) return;
    haptics.tap();
    onOpenChange(false);
    onEdit();
  };

  const handlers = useRef({ pressItem, select, preloadItem, preloadRow });

  useLayoutEffect(() => {
    handlers.current = { pressItem, select, preloadItem, preloadRow };
  });

  const onPressItem = useCallback((item: TabBarItem) => handlers.current.pressItem(item), []);
  const onPressInItem = useCallback((item: TabBarItem) => handlers.current.preloadItem(item), []);
  const onPressRow = useCallback((index: number) => handlers.current.select(index), []);
  const onPressInRow = useCallback((index: number) => handlers.current.preloadRow(index), []);

  const toggle = () => {
    haptics.tap();
    onOpenChange(!open);
  };

  const release = (outcome: TabRelease) => {
    if (outcome.type === "row") {
      select(outcome.index);
      return;
    }
    if (outcome.type !== "tab") return;
    const id = bar[outcome.index];
    const item = id && itemsById.get(id);
    if (item) pressItem(item);
  };

  const touch = useTabBarGesture({
    open,
    rowTops: menu.tops,
    slots,
    slotWidth,
    landable: bar.map((id) => itemsById.has(id)),
    currentSlot: restTabSlot({ bar, currentId, open: false }),
    snap: snapSelection,
    onOpenChange,
    onRelease: release,
  });

  const { lift } = touch;
  const { progress: opened, highlight } = touch.menu;
  const hovered = itemAt(touch.activeIndex);
  const hoveredTeamId = hovered?.teamId;
  const hoveredPersonId = hovered?.visual.type === "person" ? hovered.visual.memberId : undefined;

  useEffect(() => {
    openHeight.set(menuHeight);
  }, [menuHeight, openHeight]);

  useEffect(() => {
    if (hoveredTeamId !== undefined) preloadCircle(hoveredTeamId);
  }, [hoveredTeamId, preloadCircle]);

  useEffect(() => {
    if (hoveredPersonId !== undefined) preloadDm(hoveredPersonId);
  }, [hoveredPersonId, preloadDm]);

  useAnimatedReaction(
    () => highlight.value,
    (index, previous) => {
      if (index >= 0 && index !== previous) scheduleOnRN(preloadRow, index);
    },
  );

  const barHeight = (value: number) => {
    "worklet";
    return interpolate(value, [0, 1], [from.height, to.height]);
  };

  const slotStyle = useAnimatedStyle(() => ({ height: barHeight(morphed.value) }));

  const panelStyle = useAnimatedStyle(() => ({
    height: barHeight(morphed.value) + openHeight.value * opened.value,
    transform: [{ scale: lift.value }],
  }));

  const menuStyle = useAnimatedStyle(() => ({
    opacity: interpolate(opened.value, [0.35, 1], [0, 1], Extrapolation.CLAMP),
  }));

  const rowStyle = useAnimatedStyle(() => ({
    opacity:
      interpolate(morphed.value, [0, SEARCH_ROW_FADE_END], [1, 0], Extrapolation.CLAMP) *
      morphContent.value,
  }));

  return (
    <Animated.View style={[styles.slot, slotStyle]} pointerEvents="box-none">
      <Animated.View
        style={[styles.panel, panelStyle]}
        accessibilityViewIsModal={open}
        onAccessibilityEscape={() => onOpenChange(false)}
      >
        <MorphGlass
          radius={TAB_BAR_RADIUS}
          materialized={morph.materialized}
          parked={morph.parked}
          dissolving={morph.dissolving}
          style={StyleSheet.absoluteFill}
          className="flex-1 justify-end"
        >
          <Animated.View
            style={[{ height: menuHeight }, menuStyle]}
            pointerEvents={open ? "auto" : "none"}
            accessibilityLabel={m.mobile_settings_tab_bar_menu()}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? "auto" : "no-hide-descendants"}
          >
            <TabMenuList
              rows={rows}
              currentId={currentId}
              height={menuHeight}
              contentHeight={menu.contentHeight}
              highlight={highlight}
              contentRef={touch.menu.contentRef}
              viewportRef={touch.menu.viewportRef}
              onPressRow={onPressRow}
              onPressInRow={onPressInRow}
            />
          </Animated.View>
          <GestureDetector gesture={touch.gesture}>
            <Animated.View style={rowStyle}>
              <TabBarRow
                bar={bar}
                itemsById={itemsById}
                currentId={currentId}
                open={touch.menuShown ?? open}
                menuBadge={menuHasBadge(menuItems)}
                width={width}
                selection={{
                  position: touch.position,
                  presence: touch.presence,
                  slotWidth,
                  index: touch.activeIndex ?? (pressedSlot >= 0 ? pressedSlot : touch.restIndex),
                }}
                onPressItem={onPressItem}
                onPressInItem={onPressInItem}
                onToggle={toggle}
              />
            </Animated.View>
          </GestureDetector>
          <PanelMorphContent
            item={itemsById.get(returnId)}
            slot={bar.indexOf(returnId)}
            slotWidth={slotWidth}
            lit={morph.returnLit ?? bar.indexOf(returnId) === touch.restIndex}
            fieldWidth={fieldWidth}
            morph={morph}
          />
        </MorphGlass>
      </Animated.View>
    </Animated.View>
  );
};
