import type { QueryErrorDetails } from "@reintersect/database/zero";
import type { ReactElement, Ref } from "react";
import {
  FlashList,
  type FlashListProps,
  type FlashListRef,
  type RenderTarget,
} from "@shopify/flash-list";
import { View } from "react-native";
import { useSafeAreaInsets as useSafeAreaInsetsHook } from "react-native-safe-area-context";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { OfflineBanner, OfflineState } from "@/components/OfflineState";
import { type GetQueryReturnType, useGrowPagination } from "@/hooks/useGrowPagination";

export const ZERO_LIST_PAGE_SIZE = 20;

export type GetPageQuery<TRow, TStartRow> = (
  limit: number,
  start: TStartRow | null,
  dir: "forward" | "backward",
) => GetQueryReturnType<TRow>;

export type RenderItemProps<TStartRow> = {
  item: TStartRow;
  index: number;
  previousItem?: TStartRow | undefined;
  nextItem?: TStartRow | undefined;
  target: RenderTarget;
  // biome-ignore lint/suspicious/noExplicitAny: i'm doin the same shit as the flashlist ppl
  extraData: any;
};

export interface ZeroListProps<TRow, TStartRow>
  extends Omit<FlashListProps<TRow>, "data" | "renderItem"> {
  getPageQuery: GetPageQuery<TRow, TStartRow>;
  getRowKey: (row: TRow) => string;
  pageSize?: number;
  renderItem: (data: RenderItemProps<TStartRow>) => ReactElement;
  dir?: "forward" | "backward";
  startRow?: TStartRow | null;
  listRef?: Ref<FlashListRef<TRow>>;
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
  ...props
}: ZeroListProps<TRow, TStartRow>) => {
  const { top, bottom, left, right } = useSafeAreaInsetsHook();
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
      {offline ? <OfflineBanner /> : null}
      <FlashList
        {...props}
        ref={listRef}
        ListHeaderComponent={beforeItems?.()}
        data={query as TRow[]}
        keyExtractor={(item) => getRowKey(item as TRow)}
        onEndReachedThreshold={loadingMoreWhenScrolledByPercentage}
        onEndReached={requestMore}
        contentContainerStyle={[
          useSafeAreaInsets
            ? { paddingBottom: bottom, paddingLeft: left, paddingRight: right, paddingTop: top }
            : null,
          contentContainerStyle,
        ]}
        ListFooterComponent={
          growing && (query as TRow[] | undefined)?.length ? (
            <>
              {afterItems?.()}
              {loadingMoreItems?.() ?? <ListFooterSpinner />}
            </>
          ) : (
            afterItems?.()
          )
        }
        renderItem={({ item, index, target, extraData }) =>
          renderItem({
            item: item as unknown as TStartRow,
            index,
            previousItem: (query as TStartRow[])[index - 1],
            nextItem: (query as TStartRow[])[index + 1],
            target,
            extraData,
          })
        }
      />
    </View>
  );
};
