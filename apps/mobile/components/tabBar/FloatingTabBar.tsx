import type { BottomTabBarProps } from "expo-router/js-tabs";
import type { TabBarItem, TabsHandle } from "@/components/tabBar/types";
import { TabActions } from "expo-router/react-navigation";
import { memo, useEffect, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  LayoutAnimationConfig,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BarEdge } from "@/components/tabBar/BarEdge";
import { BAR_PARK_OFFSET } from "@/components/tabBar/barMotion";
import { ReturnIconPreload } from "@/components/tabBar/ReturnIconPreload";
import { SearchEdgeCue } from "@/components/tabBar/SearchEdgeCue";
import { SearchGlassMorph } from "@/components/tabBar/SearchGlassMorph";
import { SearchLandingCue } from "@/components/tabBar/SearchLandingCue";
import { TabBarEditorSheet } from "@/components/tabBar/TabBarEditorSheet";
import { TabBarPanel } from "@/components/tabBar/TabBarPanel";
import {
  useLastTab,
  usePublishAccessorySuppressed,
  usePublishBarEdge,
  usePublishTabsHandle,
  useTabBarLeaving,
  useTabBarMotion,
  useTabBarParked,
  useTabsHandle,
} from "@/components/tabBar/TabBarProvider";
import { SearchButtonReplica, TabBarRowReplica } from "@/components/tabBar/TabBarReplica";
import { TabBarSearchButton } from "@/components/tabBar/TabBarSearchButton";
import { restTabSlot, tabSlotWidth } from "@/components/tabBar/tabSlotGeometry";
import { useBarRouteView } from "@/components/tabBar/useBarRouteView";
import { useMorphStage } from "@/components/tabBar/useMorphStage";
import { useSearchMorph } from "@/components/tabBar/useSearchMorph";
import { useTabBarLayout } from "@/components/tabBar/useTabBarLayout";
import { useTabBarNavigation } from "@/components/tabBar/useTabBarNavigation";
import { BAR_TAB_DESTINATIONS } from "@/components/tabBar/useTabDestinations";
import { SEARCH_TAB_ROUTE } from "@/lib/tabBar/destinations";
import {
  TAB_BAR_GUTTER,
  TAB_BAR_HEIGHT,
  TAB_BAR_SEARCH_GAP,
  TAB_MENU_TOP_MARGIN,
  tabBarBottomOffset,
} from "@/lib/tabBar/geometry";

const HIDE_MS = 240;
const SEARCH_PRELOAD_DELAY_MS = 1500;
const STOWED_OFFSET = 10_000;
const BAR_ENTER = SlideInDown.duration(HIDE_MS);
const BAR_EXIT = SlideOutDown.duration(HIDE_MS);
const BAR_FRAME = { height: TAB_BAR_HEIGHT };

interface BarLayerOptions {
  readonly idle: boolean;
  readonly parked: boolean;
  readonly slide: boolean;
}

const barLayer = ({ idle, parked, slide }: BarLayerOptions) => ({
  entering: slide && idle ? BAR_ENTER : undefined,
  exiting: slide && idle ? BAR_EXIT : undefined,
  pointerEvents: idle ? ("box-none" as const) : ("none" as const),
  accessibilityElementsHidden: parked,
  importantForAccessibility: parked ? ("no-hide-descendants" as const) : ("auto" as const),
});

const parkLayer = (parked: boolean) => ({
  pointerEvents: parked ? ("none" as const) : ("box-none" as const),
  accessibilityElementsHidden: parked,
  importantForAccessibility: parked ? ("no-hide-descendants" as const) : ("auto" as const),
});

const FloatingTabBarView = ({ navigation, tabsKey, focusedRoute }: TabsHandle) => {
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const parked = useTabBarParked();
  const leaving = useTabBarLeaving();
  const motion = useTabBarMotion();
  const layout = useTabBarLayout();
  const { go, pressTab } = useTabBarNavigation({ navigation });
  const lastTab = useLastTab();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const bottom = tabBarBottomOffset(insets.bottom);
  const barWidth = windowWidth - TAB_BAR_GUTTER * 2 - TAB_BAR_SEARCH_GAP - TAB_BAR_HEIGHT;
  const search = useSearchMorph({
    onArrive: () => pressTab(SEARCH_TAB_ROUTE),
    onLeave: () => navigation.dispatch({ ...TabActions.jumpTo(lastTab), target: tabsKey }),
  });
  const idle = search.phase === "idle";
  const restProgress = useSharedValue(0);
  const { content: searchContent } = search;
  const { shift, presence } = motion;
  const content = useDerivedValue(() => searchContent.get() * presence.get());
  const parkStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -BAR_PARK_OFFSET * shift.get() }],
  }));
  const morph = {
    progress: restProgress,
    content,
    materialized: search.materialized,
    parked: search.parked,
    dissolving: leaving,
    returnLit: search.origin?.returnLit,
    bar: BAR_FRAME,
    toolbar: BAR_FRAME,
  };
  const barRoute = useBarRouteView({
    items: [...layout.barItems, ...layout.menuItems],
    focusedRoute,
  });
  const liveId = barRoute.currentId;
  const accessory = barRoute.onCircleFeed && !open && idle;
  const returnId = BAR_TAB_DESTINATIONS[lastTab];
  const staged = useMorphStage({ idle, liveId, returnId });
  const layer = barLayer({ idle, parked: morph.parked, slide: !reduceMotion });
  const currentId = search.origin ? search.origin.currentId : liveId;

  usePublishBarEdge({
    accessory,
    hidden: parked || leaving || morph.parked || search.stowed || (search.shown && idle),
  });
  usePublishAccessorySuppressed(open || search.phase === "opening");

  useEffect(() => {
    if (parked) setOpen(false);
  }, [parked]);

  useEffect(() => {
    const timer = setTimeout(() => navigation.preload(SEARCH_TAB_ROUTE), SEARCH_PRELOAD_DELAY_MS);

    return () => clearTimeout(timer);
  }, [navigation]);

  const navigate = (item: TabBarItem) => go(item.target);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <ReturnIconPreload itemsById={layout.itemsById} lastTab={lastTab} />
      {open ? (
        <Pressable
          testID="tabBarScrim"
          style={StyleSheet.absoluteFill}
          accessible={false}
          onPress={() => setOpen(false)}
        />
      ) : null}
      {search.handing ? <SearchEdgeCue /> : null}
      <SearchGlassMorph
        stage={search.stage}
        motion={search.motion}
        shown={search.overlay}
        covering={search.covering}
        fieldText={search.fieldText}
        closing={search.closing}
        revealing={search.revealing}
        handing={search.handing}
        returnIcon={layout.itemsById.get(staged.returnId)?.nativeIcon ?? "house"}
        returnSlot={layout.bar.indexOf(staged.returnId)}
        slotWidth={tabSlotWidth({ width: barWidth, slots: layout.bar.length + 1 })}
        replica={{
          row: (
            <TabBarRowReplica
              bar={layout.bar}
              itemsById={layout.itemsById}
              menuItems={layout.menuItems}
              currentId={staged.liveId}
              returnId={staged.returnId}
              withReturn={search.handing}
              width={barWidth}
            />
          ),
          search: <SearchButtonReplica />,
          rowWidth: barWidth,
        }}
      />
      {search.cueing ? (
        <SearchLandingCue key={search.motion} onShown={search.onRetractShown} />
      ) : null}
      <Animated.View style={[StyleSheet.absoluteFill, parkStyle]} {...parkLayer(parked)}>
        <LayoutAnimationConfig skipEntering>
          {search.shown && idle ? null : (
            <Animated.View
              key={search.session}
              entering={layer.entering}
              exiting={layer.exiting}
              style={[styles.bar, { bottom }, search.stowed && styles.stowed]}
              pointerEvents={layer.pointerEvents}
              accessibilityElementsHidden={layer.accessibilityElementsHidden}
              importantForAccessibility={layer.importantForAccessibility}
            >
              <View style={styles.row} pointerEvents="box-none">
                <TabBarPanel
                  bar={layout.bar}
                  itemsById={layout.itemsById}
                  menuItems={layout.menuItems}
                  currentId={currentId}
                  open={open}
                  menuSpace={
                    windowHeight - insets.top - bottom - TAB_BAR_HEIGHT - TAB_MENU_TOP_MARGIN
                  }
                  width={barWidth}
                  returnId={returnId}
                  fieldWidth={barWidth}
                  morph={morph}
                  snapSelection={parked || barRoute.returning !== undefined}
                  onOpenChange={setOpen}
                  onNavigate={navigate}
                  onEdit={() => setEditing(true)}
                />
                <TabBarSearchButton
                  selected={focusedRoute === SEARCH_TAB_ROUTE}
                  morph={morph}
                  onPress={() => {
                    setOpen(false);
                    search.enter({
                      currentId,
                      returnLit:
                        layout.bar.indexOf(returnId) ===
                        restTabSlot({ bar: layout.bar, currentId, open: false }),
                    });
                  }}
                />
              </View>
            </Animated.View>
          )}
        </LayoutAnimationConfig>
      </Animated.View>
      <TabBarEditorSheet visible={editing} layout={layout} onClose={() => setEditing(false)} />
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { left: 0, position: "absolute", right: 0 },
  stowed: { transform: [{ translateX: -STOWED_OFFSET }] },
  row: {
    alignItems: "flex-end",
    flexDirection: "row",
    gap: TAB_BAR_SEARCH_GAP,
    paddingHorizontal: TAB_BAR_GUTTER,
  },
});

const FloatingTabBar = memo(FloatingTabBarView);

export const FloatingTabBarHost = () => {
  const handle = useTabsHandle();

  return handle ? <FloatingTabBar {...handle} /> : null;
};

export const TabBarBridge = ({ state, navigation }: BottomTabBarProps) => {
  usePublishTabsHandle({
    navigation,
    tabsKey: state.key,
    focusedRoute: state.routes[state.index]?.name,
  });

  return <BarEdge />;
};
