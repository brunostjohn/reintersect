import type { LegendListProps, LegendListRef } from "@legendapp/list/react-native";
import type { QueryErrorDetails } from "@reintersect/database/zero";
import type { ReactElement, Ref } from "react";
import { LegendList } from "@legendapp/list/react-native";
import { StyleSheet, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets as useSafeAreaInsetsHook } from "react-native-safe-area-context";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { presenceFadeIn, presenceFadeOut } from "@/components/native/presenceMotion";
import { OfflineBanner, OfflineState } from "@/components/OfflineState";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { type GetQueryReturnType, useGrowPagination } from "@/hooks/useGrowPagination";
import { useSettledHeaderHeight } from "@/hooks/useSettledHeaderHeight";
import { withListRowKey } from "@/lib/lists/listRowKey";

export const ZERO_LIST_PAGE_SIZE = 20;

const ZERO_LIST_MVCP = { data: true };

export type GetPageQuery<TRow, TStartRow> = (
  limit: number,
  start: TStartRow | null,
  dir: "forward" | "backward",
) => GetQueryReturnType<TRow>;

export type RenderItemProps<TStartRow> = {
  item: TStartRow;
  // biome-ignore lint/suspicious/noExplicitAny: i'm doin the same shit as the legend list ppl
  extraData: any;
};

export interface ZeroListProps<TRow, TStartRow>
  extends Omit<LegendListProps<TRow>, "data" | "renderItem"> {
  getPageQuery: GetPageQuery<TRow, TStartRow>;
  getRowKey: (row: TRow) => string;
  pageSize?: number;
  renderItem: (data: RenderItemProps<TStartRow>) => ReactElement;
  estimatedItemSize: number;
  dir?: "forward" | "backward";
  startRow?: TStartRow | null;
  listRef?: Ref<LegendListRef>;
  basePageSize?: number;
  loadingMoreItems?: () => ReactElement;
  empty?: () => ReactElement;
  error?: (details: QueryErrorDetails) => ReactElement;
  skeleton?: () => ReactElement;
  beforeItems?: () => ReactElement;
  afterItems?: () => ReactElement;
  loadingMoreWhenScrolledByPercentage?: number;
  useSafeAreaInsets?: boolean;
}

export const ZeroList = <TRow, TStartRow>({
  listRef,
  dir = "backward",
  startRow,
  renderItem,
  getPageQuery,
  getRowKey,
  pageSize = ZERO_LIST_PAGE_SIZE,
  basePageSize,
  beforeItems,
  afterItems,
  error,
  skeleton,
  empty,
  loadingMoreItems,
  loadingMoreWhenScrolledByPercentage = 2,
  useSafeAreaInsets = false,
  contentContainerStyle,
  extraData,
  ...props
}: ZeroListProps<TRow, TStartRow>) => {
  const { top, bottom, left, right } = useSafeAreaInsetsHook();
  const tabBarInset = useTabBarInset();
  const headerHeight = useSettledHeaderHeight();
  const reduceMotion = useReducedMotion();
  const {
    details,
    growing,
    offline,
    requestMore,
    rows: query,
  } = useGrowPagination({
    basePageSize,
    pageSize,
    query: (limit) => getPageQuery(limit, startRow ?? null, dir),
  });

  if (details?.type === "error") {
    return <>{error?.(details)}</>;
  }

  if (details?.type === "unknown" && (!query || (query as TStartRow[])?.length === 0)) {
    if (offline) {
      return <OfflineState />;
    }
    return <>{skeleton?.()}</>;
  }

  if (details?.type === "complete" && (query as TStartRow[])?.length === 0) {
    return <>{empty?.()}</>;
  }

  return (
    <View className="flex-1">
      <LegendList
        maintainVisibleContentPosition={ZERO_LIST_MVCP}
        {...props}
        ref={listRef}
        recycleItems
        extraData={extraData}
        ListHeaderComponent={beforeItems?.()}
        data={query as TRow[]}
        keyExtractor={getRowKey}
        onEndReachedThreshold={loadingMoreWhenScrolledByPercentage}
        onEndReached={requestMore}
        contentContainerStyle={StyleSheet.flatten([
          useSafeAreaInsets
            ? { paddingBottom: bottom, paddingLeft: left, paddingRight: right, paddingTop: top }
            : null,
          contentContainerStyle,
        ])}
        ListFooterComponent={
          <>
            {afterItems?.()}
            {growing && (query as TRow[] | undefined)?.length
              ? (loadingMoreItems?.() ?? <ListFooterSpinner />)
              : null}
            {tabBarInset > 0 ? <View style={{ height: tabBarInset }} /> : null}
          </>
        }
        renderItem={withListRowKey(getRowKey, ({ item }) =>
          renderItem({ item: item as unknown as TStartRow, extraData }),
        )}
      />
      {offline ? (
        <Animated.View
          pointerEvents="none"
          className="absolute inset-x-0"
          style={{ top: headerHeight }}
          entering={presenceFadeIn(reduceMotion)}
          exiting={presenceFadeOut(reduceMotion)}
        >
          <OfflineBanner />
        </Animated.View>
      ) : null}
    </View>
  );
};
