import type { LegendListRef, LegendListRenderItemProps } from "@legendapp/list/react-native";
import type { ReactElement } from "react";
import type { LayoutChangeEvent, ScrollView } from "react-native";
import type { DerivedValue, SharedValue } from "react-native-reanimated";
import type { ChatSurface } from "@/components/chat/model/surface";
import type { ChatRowEntry, ChatVisibleRange, ChatWindow } from "@/hooks/chat/types";
import type { ChatRowEstimator } from "./useChatRowEstimates";
import { LegendList } from "@legendapp/list/react-native";
import { captureException } from "@sentry/react-native";
import { Option } from "effect";
import { useNavigation } from "expo-router";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedRef,
  useReducedMotion,
  useScrollOffset,
} from "react-native-reanimated";
import { RowLivenessContext, useRowLiveness } from "@/components/blocks/host/rowLiveness";
import { ChatMessageActionsProvider } from "@/components/chat/actions/ChatMessageActions";
import { CHAT_ROW_ESTIMATE } from "@/components/chat/model/chatSize";
import {
  useKeyboardLiftStyle,
  useScreenKeyboardMotion,
  useSettledKeyboardLift,
} from "@/components/keyboardBarMotion";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { SCROLL_EDGE_CLEARANCE } from "@/components/native/scrollEdge";
import { ListRowKeyContext } from "@/lib/lists/listRowKey";
import { nativeScrollView } from "@/lib/lists/nativeScrollView";
import { ChatParkedTail } from "./ChatParkedTail";
import {
  chatItemType,
  indexOfKey,
  initialScrollOf,
  sameVisibleRange,
  visibleRangeOf,
} from "./chatListItems";
import { arrivalEntering } from "./chatRowArrival";
import { JumpToLatestButton } from "./JumpToLatestButton";
import { useChatArrivals } from "./useChatArrivals";
import { useChatFollowEase } from "./useChatFollowEase";
import { useChatLanding } from "./useChatLanding";
import { useChatListScroll } from "./useChatListScroll";
import { useChatRowEstimates } from "./useChatRowEstimates";

export const CHAT_EDGE_SLOT = 40;
export const CHAT_JUMP_GAP = 16;
const CHAT_DRAW_DISTANCE = 500;
const CHAT_OPEN_DRAW_DISTANCE = 250;
const CHAT_FOLLOW_THRESHOLD = 0.5;
const CHAT_MVCP = { data: true, size: true };
const CHAT_FOLLOW_ON = { dataChange: true, itemLayout: true, layout: true, footerLayout: true };
const CHAT_FOLLOW = { animated: true, on: CHAT_FOLLOW_ON };
const CHAT_FOLLOW_INSTANT = { animated: false, on: CHAT_FOLLOW_ON };
const LIFTED_FRAME = { flex: 1 } as const;

export type ChatRowInfo<TRow> = Pick<ChatRowEntry<TRow>, "previous" | "next" | "isFirstUnread">;

export interface ChatListProps<TRow> {
  window: ChatWindow<TRow>;
  scope: string;
  renderRow: (row: TRow, info: ChatRowInfo<TRow>) => ReactElement | null;
  typeOf?: (row: TRow) => string;
  estimateOf?: ChatRowEstimator<TRow>;
  footer?: ReactElement | null;
  empty?: ReactElement | null;
  placeholder?: ReactElement | null;
  topInset?: number;
  bottomInset?: number;
  landingInset?: number;
  startSlot?: number;
  startShown?: boolean;
  alignStart?: boolean;
  jumpButton?: boolean;
  extraData?: unknown;
  surface?: ChatSurface;
  scrollOffset?: SharedValue<number>;
  depth?: DerivedValue<number>;
  onCalmChange?: (calm: boolean) => void;
  testID?: string;
}

interface ChatEdgeProps {
  proven: boolean;
  provenHeight?: number;
}

const ChatEdge = ({ proven, provenHeight = CHAT_EDGE_SLOT }: ChatEdgeProps) => (
  <View
    className="items-center justify-center"
    style={{ height: proven ? provenHeight : CHAT_EDGE_SLOT }}
  >
    {proven ? null : <ActivityIndicator size="small" />}
  </View>
);

export const ChatList = <TRow,>({
  window,
  scope,
  renderRow,
  typeOf,
  estimateOf,
  footer = null,
  empty = null,
  placeholder = null,
  topInset = 0,
  bottomInset = 0,
  landingInset = 0,
  startSlot,
  startShown,
  alignStart = false,
  jumpButton = true,
  extraData,
  surface,
  scrollOffset,
  depth,
  onCalmChange,
  testID,
}: ChatListProps<TRow>) => {
  const listRef = useRef<LegendListRef>(null);
  const scrollRef = useAnimatedRef<ScrollView>();
  const visible = useRef<ChatVisibleRange | null>(null);
  const reduceMotion = useReducedMotion();
  const navigation = useNavigation();
  const keyboard = useScreenKeyboardMotion();
  const keyboardLift = useSettledKeyboardLift(keyboard);
  const jumpLift = useKeyboardLiftStyle(keyboard);
  const { landing, controller, entries, startProven, endProven, generation, status } = window;
  const mounted = status === "ready";
  const rowLiveness = useRowLiveness<ChatRowEntry<TRow>>(`${scope}:${generation}`);
  const startEdge = startShown ?? startProven;
  const itemType = useCallback(
    (entry: ChatRowEntry<TRow>) => chatItemType(entry, typeOf),
    [typeOf],
  );
  const estimates = useChatRowEstimates({ scope, estimateOf, typeOf: itemType });

  const reportVisible = () => {
    const state = listRef.current?.getState();
    estimates.auditList(state);
    if (state === undefined) return;

    const range = visibleRangeOf<TRow>(state);
    if (Option.isNone(range) || sameVisibleRange(visible.current, range.value)) return;

    visible.current = range.value;
    controller.reportVisible?.(range.value);
  };

  const scroll = useChatListScroll({
    listRef,
    controller,
    state: {
      version: window.version,
      endProven,
      landing: landing !== null,
      reduceMotion,
      topInset,
      bottomInset,
      onCalmChange: (calm) => {
        if (calm) visible.current = null;
        onCalmChange?.(calm);
      },
      onCalmScroll: reportVisible,
    },
  });
  const clearance = topInset + SCROLL_EDGE_CLEARANCE + landingInset;
  const landingEvents = useChatLanding({
    listRef,
    landing,
    generation,
    mounted,
    indexOfKey: (key) => indexOfKey(entries, key),
    clearance,
    empty: entries.length === 0,
    onLanded: controller.landed,
  });
  const arrivals = useChatArrivals({
    window,
    isFocused: () => navigation.isFocused(),
    onOwnArrival: () => scroll.stickToEnd(followEase.instant),
  });
  const listOffset = useScrollOffset(mounted ? scrollRef : null, scrollOffset);
  const followEase = useChatFollowEase({
    offset: listOffset,
    arrival: arrivals.arrival,
    reduceMotion,
  });
  const listLift = useKeyboardLiftStyle(keyboard, followEase.ease);

  useLayoutEffect(() => {
    if (!mounted) return;

    const native = nativeScrollView(listRef.current);
    if (!native) return;

    try {
      scrollRef(native);
    } catch (error) {
      captureException(error);
    }
  }, [scrollRef, mounted]);

  const renderItem = ({ item }: LegendListRenderItemProps<ChatRowEntry<TRow>>) => {
    const row = renderRow(item.row, item);

    return (
      <ListRowKeyContext.Provider value={item.key}>
        {Option.match(arrivals.motionOf(item.key), {
          onNone: () => row,
          onSome: (motion) => (
            <Animated.View key={item.key} entering={arrivalEntering(motion, reduceMotion)}>
              {row}
            </Animated.View>
          ),
        })}
      </ListRowKeyContext.Provider>
    );
  };
  const keyOf = useCallback((entry: ChatRowEntry<TRow>) => entry.key, []);
  const contentStyle = useMemo(
    () => ({ paddingTop: topInset, paddingBottom: bottomInset }),
    [topInset, bottomInset],
  );
  const indicatorInsets = useMemo(
    () => ({ top: topInset + keyboardLift, bottom: bottomInset }),
    [topInset, keyboardLift, bottomInset],
  );
  const reachInsets = useMemo(() => ({ top: keyboardLift }), [keyboardLift]);

  const follow = followEase.instant ? CHAT_FOLLOW_INSTANT : CHAT_FOLLOW;
  const initialScroll = initialScrollOf(landingEvents.placement);
  const startEdgeSlot = <ChatEdge proven={startEdge} provenHeight={startSlot} />;
  const endEdgeSlot = endProven && footer !== null ? footer : <ChatEdge proven={endProven} />;
  const list = (
    <RowLivenessContext value={rowLiveness.liveness}>
      <LegendList
        {...scroll.listProps}
        onScrollBeginDrag={() => {
          followEase.release();
          scroll.listProps.onScrollBeginDrag();
        }}
        {...initialScroll}
        ref={listRef}
        dataKey={landingEvents.dataKey}
        testID={testID}
        data={entries}
        renderItem={renderItem}
        keyExtractor={keyOf}
        getItemType={itemType}
        getEstimatedItemSize={estimates.estimateItem}
        estimatedItemSize={CHAT_ROW_ESTIMATE}
        estimatedListSize={estimates.listSize}
        estimatedHeaderSize={startEdge ? (startSlot ?? CHAT_EDGE_SLOT) : CHAT_EDGE_SLOT}
        extraData={extraData}
        recycleItems
        alignItemsAtEnd={!alignStart}
        maintainVisibleContentPosition={CHAT_MVCP}
        maintainScrollAtEnd={endProven && landing === null ? follow : false}
        maintainScrollAtEndThreshold={CHAT_FOLLOW_THRESHOLD}
        onReady={() => {
          landingEvents.onReady();
          visible.current = null;
          reportVisible();
        }}
        onItemSizeChanged={estimates.recordItem}
        onLayout={(event: LayoutChangeEvent) => {
          estimates.measureWidth(event.nativeEvent.layout.width);
          scroll.listProps.onLayout(event);
        }}
        scrollsToTop={false}
        drawDistance={landingEvents.ready ? CHAT_DRAW_DISTANCE : CHAT_OPEN_DRAW_DISTANCE}
        contentContainerStyle={contentStyle}
        contentInset={reachInsets}
        scrollIndicatorInsets={indicatorInsets}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        ListHeaderComponent={startEdgeSlot}
        ListEmptyComponent={window.empty ? empty : null}
        ListFooterComponent={endEdgeSlot}
        viewabilityConfigCallbackPairs={rowLiveness.viewabilityConfigCallbackPairs}
      />
      <ChatParkedTail
        parked={initialScroll.initialScrollAtEnd}
        alignStart={alignStart}
        ready={landingEvents.ready}
        entries={entries}
        estimate={estimates.estimateItem}
        renderRow={(entry) => renderRow(entry.row, entry)}
        height={estimates.listSize.height}
        header={startEdgeSlot}
        footer={endEdgeSlot}
        topInset={topInset}
        bottomInset={bottomInset}
      />
    </RowLivenessContext>
  );

  return (
    <View collapsable={false} className="flex-1">
      {mounted ? (
        <>
          <Animated.View style={[LIFTED_FRAME, listLift]}>
            {surface === undefined ? (
              list
            ) : (
              <ChatMessageActionsProvider surface={surface}>{list}</ChatMessageActionsProvider>
            )}
          </Animated.View>
          <HeaderEdgeDepth top={topInset} depth={depth} />
        </>
      ) : (
        <View style={StyleSheet.absoluteFill} className="bg-background">
          {placeholder}
        </View>
      )}
      {jumpButton ? (
        <Animated.View
          pointerEvents="box-none"
          className="absolute inset-x-0 items-center"
          style={[{ bottom: bottomInset + CHAT_JUMP_GAP }, jumpLift]}
        >
          <JumpToLatestButton
            visible={window.awayFromEnd}
            unseen={arrivals.unseen}
            onPress={window.jumpToLatest}
          />
        </Animated.View>
      ) : null}
    </View>
  );
};
