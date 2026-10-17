import type { AppStreamLogRow } from "@reintersect/zero";
import type { ReactElement } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { AppLogContextValue } from "./appLogContext";
import type { AppLogQueryArgs } from "./appLogFilters";
import type { AppLogPlacedItem } from "./appLogPlacement";
import type { AppLogActions } from "./useAppLogActions";
import type { AppStreamSubscriptions } from "./useAppStreamSubscriptions";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { APP_STREAM_LOG_PAGE_SIZE } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useCallback, useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSnapshotHold } from "@/components/circleChat/snapshotHold";
import { resolvesAll } from "@/components/circleChat/streamLookups";
import { useConversationCards } from "@/components/circleChat/useStreamCards";
import { appLogPageQuery } from "@/components/circleChat/views/circleViewQueries";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { RowUpgradesProvider } from "@/components/lists/rowUpgrades";
import { useScrollCalm } from "@/components/lists/useScrollCalm";
import { ReactionActorsHost } from "@/components/reactions/ReactionActorsHost";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { AppLogEmpty } from "./AppLogEmpty";
import { AppLogArrival, AppLogEntry } from "./AppLogEntry";
import { AppLogLatestPill } from "./AppLogLatestPill";
import { AppLogContext } from "./appLogContext";
import { appLogLoadState, isAppLogFiltered } from "./appLogFilters";
import { appLogPlacedItems, newAboveKey, newestCreatedAt } from "./appLogPlacement";
import { useAppLogArrivals } from "./useAppLogArrivals";
import { useAppLogFocus } from "./useAppLogFocus";

const LOAD_MORE_THRESHOLD = 1.5;

const LIST_END_PADDING = 24;

const PILL_GAP = 8;

const LOG_ROW_ESTIMATE = 56;

const LOG_MVCP = { data: true };

const NO_ROWS: ReadonlyArray<AppStreamLogRow> = [];

const itemKey = ({ key }: AppLogPlacedItem<AppStreamLogRow>) => key;

const sameRows = (a: ReadonlyArray<AppStreamLogRow>, b: ReadonlyArray<AppStreamLogRow>) =>
  a.length === b.length && a.every((row, index) => row === b[index]);

const movedThreadIds = (rows: ReadonlyArray<AppStreamLogRow>) =>
  Array.dedupe(
    Array.filterMap(rows, ({ postId, post }) =>
      post?.promotedAt == null ? Option.none() : Option.some(postId),
    ),
  );

export interface AppLogListProps {
  teamId: string;
  teamSlug: string;
  args: AppLogQueryArgs;
  streamName: string | null;
  watermarks: ReadonlyMap<string, number> | null;
  now: number;
  writable: boolean;
  actions: AppLogActions;
  subscriptions: AppStreamSubscriptions;
  header: ReactElement;
  onNewest: (createdAt: number | null) => void;
  onClearFilters: () => void;
}

export const AppLogList = ({
  teamId,
  teamSlug,
  args,
  streamName,
  watermarks,
  now,
  writable,
  actions,
  subscriptions,
  header,
  onNewest,
  onClearFilters,
}: AppLogListProps) => {
  const headerHeight = useSettledHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const { calm, calmHandlers } = useScrollCalm();
  const page = useGrowPagination({
    pageSize: APP_STREAM_LOG_PAGE_SIZE,
    query: (limit) => appLogPageQuery({ teamId, args, limit }),
  });
  const rows = page.rows ?? [];
  const settled = page.details.type === "complete";
  const arrivals = useAppLogArrivals<AppStreamLogRow>({
    rows,
    settled,
    topInset: headerHeight,
    keyOf: ({ id }) => id,
  });
  const hold = useSnapshotHold({ scope: teamId, next: arrivals.shown, same: sameRows });
  const movedIds = useMemo(
    () => movedThreadIds(hold.held === null ? arrivals.shown : [...hold.held, ...arrivals.shown]),
    [hold.held, arrivals.shown],
  );
  const titles = useConversationCards({ teamId, postIds: movedIds });
  const shownRows =
    hold.settle(resolvesAll(titles.resolved, movedThreadIds(arrivals.shown))) ?? NO_ROWS;
  const items = appLogPlacedItems({
    rows: shownRows,
    newAbove: newAboveKey({ rows: shownRows, watermarks }),
  });
  const focus = useAppLogFocus({
    teamId,
    order: Array.map(shownRows, ({ id, postId }) => ({ key: id, conversationId: postId })),
  });
  const newest = newestCreatedAt(rows);
  const rowData = useMemo(
    () => ({ arrived: arrivals.arrived, teamSlug, titles: titles.rows }),
    [arrivals.arrived, teamSlug, titles.rows],
  );
  const state = appLogLoadState({ detailsType: page.details.type, count: rows.length });
  const toggleExpanded = useCallback(
    (key: string) =>
      setExpanded((current) => {
        const next = new Set(current);

        if (next.has(key)) next.delete(key);
        else next.add(key);

        return next;
      }),
    [],
  );
  const context = useMemo(
    (): AppLogContextValue => ({
      teamId,
      now,
      writable,
      actions,
      subscriptions,
      focus,
      expanded,
      toggleExpanded,
    }),
    [teamId, now, writable, actions, subscriptions, focus, expanded, toggleExpanded],
  );

  useEffect(() => {
    onNewest(newest);
  }, [newest, onNewest]);

  const beginDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    arrivals.onScrollBeginDrag(event);
    calmHandlers.onScrollBeginDrag();
  };

  return (
    <AppLogContext.Provider value={context}>
      <ReactionActorsHost>
        <RowUpgradesProvider ready={items.length > 0 && calm}>
          <LegendList
            {...calmHandlers}
            refScrollView={arrivals.scrollRef}
            testID="appLogList"
            accessibilityLabel={m.circles_apps_label()}
            data={items}
            extraData={rowData}
            keyExtractor={itemKey}
            renderItem={withListRowKey(itemKey, ({ item }) => {
              const arrived = arrivals.arrived.has(item.key);

              return (
                <AppLogArrival key={arrived ? `arrived:${item.key}` : "rest"} arrived={arrived}>
                  <AppLogEntry
                    item={item}
                    teamSlug={teamSlug}
                    card={titles.rows.get(item.row.postId)}
                  />
                </AppLogArrival>
              );
            })}
            recycleItems
            estimatedItemSize={LOG_ROW_ESTIMATE}
            maintainVisibleContentPosition={LOG_MVCP}
            contentInsetAdjustmentBehavior="automatic"
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={arrivals.onScroll}
            onScrollBeginDrag={beginDrag}
            scrollIndicatorInsets={{ bottom: tabBarInset }}
            ListHeaderComponent={header}
            ListEmptyComponent={
              <AppLogEmpty
                state={state}
                filtered={isAppLogFiltered(args)}
                streamName={streamName}
                search={args.search}
                onClearFilters={onClearFilters}
                onRetry={() => {
                  if (page.details.type === "error") page.details.retry();
                }}
              />
            }
            ListFooterComponent={
              <View style={{ paddingBottom: LIST_END_PADDING + Math.max(tabBarInset, bottom) }}>
                {page.growing && rows.length > 0 ? <ListFooterSpinner /> : null}
              </View>
            }
            onEndReachedThreshold={LOAD_MORE_THRESHOLD}
            onEndReached={page.requestMore}
          />
        </RowUpgradesProvider>
      </ReactionActorsHost>
      <View
        pointerEvents="box-none"
        className="absolute inset-x-0 items-center"
        style={{ top: headerHeight + PILL_GAP }}
      >
        <AppLogLatestPill
          newCount={arrivals.heldCount}
          away={arrivals.away}
          onPress={arrivals.showLatest}
        />
      </View>
    </AppLogContext.Provider>
  );
};
