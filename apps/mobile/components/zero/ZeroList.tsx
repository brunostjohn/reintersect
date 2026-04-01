import type {
  DefaultContext,
  DefaultSchema,
  QueryErrorDetails,
  QueryOrQueryRequest,
} from "@reintersect/database/zero";
import { useQuery } from "@reintersect/database/zero/react";
import {
  FlashList,
  type FlashListProps,
  type FlashListRef,
  type RenderTarget,
} from "@shopify/flash-list";
import { type ReactElement, type Ref, useLayoutEffect, useState } from "react";
import { useSafeAreaInsets as useSafeAreaInsetsHook } from "react-native-safe-area-context";

export type GetQueryReturnType<TReturn> = QueryOrQueryRequest<
  keyof DefaultSchema["tables"] & string,
  // biome-ignore lint/suspicious/noExplicitAny: valid use of ts generic
  any, // input
  // biome-ignore lint/suspicious/noExplicitAny: valid use of ts generic
  any, // output
  DefaultSchema,
  TReturn,
  DefaultContext
>;

export type GetPageQuery<TRow, TStartRow> = (
  limit: number,
  start: TStartRow | null,
  dir: "forward" | "backward",
) => GetQueryReturnType<TRow>;

export type GetSingleQuery<TRow> = (id: string) => GetQueryReturnType<TRow | undefined>;

export type RenderItemProps<TRow, TStartRow> = {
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
  toStartRow: (row: TRow) => TStartRow;
  getPageQuery: GetPageQuery<TRow, TStartRow>;
  getSingleQuery: GetSingleQuery<TRow>;
  getRowKey: (row: TRow) => string;
  pageSize?: number;
  renderItem: (data: RenderItemProps<TRow, TStartRow>) => ReactElement;
  dir?: "forward" | "backward";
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
  renderItem,
  toStartRow,
  getPageQuery,
  getSingleQuery,
  getRowKey,
  pageSize = 20,
  basePageSize,
  beforeItems,
  afterItems,
  error,
  skeleton,
  empty,
  loadingMoreItems,
  loadingMoreWhenScrolledByPercentage = 0.5,
  useSafeAreaInsets = false,
  ...props
}: ZeroListProps<TRow, TStartRow>) => {
  const initialSize = basePageSize ?? pageSize;
  const [additionalPagesFetched, setAdditionalPagesFetched] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const totalItems = initialSize + additionalPagesFetched * pageSize;
  const [query, details] = useQuery(getPageQuery(totalItems, null, dir));
  const { top, bottom, left, right } = useSafeAreaInsetsHook();

  const handleEndReached = () => {
    if (refreshing) return;
    setAdditionalPagesFetched(additionalPagesFetched + 1);
    setRefreshing(true);
  };

  useLayoutEffect(() => {
    if (!refreshing) return;

    if (details?.type === "complete") {
      setRefreshing(false);
    }
  }, [refreshing, details]);

  if (details?.type === "error") {
    return <>{error?.(details)}</>;
  }

  if (details?.type === "unknown" && (!query || (query as TStartRow[])?.length === 0)) {
    return <>{skeleton?.()}</>;
  }

  if (details?.type === "complete" && (query as TStartRow[])?.length === 0) {
    return <>{empty?.()}</>;
  }

  return (
    <FlashList
      {...props}
      ref={listRef}
      ListHeaderComponent={beforeItems?.()}
      refreshing={refreshing}
      data={query as TRow[]}
      keyExtractor={(item) => getRowKey(item as TRow)}
      onEndReachedThreshold={loadingMoreWhenScrolledByPercentage}
      onEndReached={handleEndReached}
      contentContainerStyle={{
        paddingTop: useSafeAreaInsets ? top : 0,
        paddingBottom: useSafeAreaInsets ? bottom : 0,
        paddingLeft: useSafeAreaInsets ? left : 0,
        paddingRight: useSafeAreaInsets ? right : 0,
      }}
      ListFooterComponent={
        query &&
        details?.type === "unknown" &&
        (query as TRow[]).length > 0 &&
        (query as TRow[])?.length < totalItems ? (
          <>
            {afterItems?.()}
            {loadingMoreItems?.()}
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
  );
};
