import type { ReactElement, ReactNode } from "react";
import { LegendList } from "@legendapp/list/react-native";
import { View } from "react-native";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { RowUpgradesProvider } from "@/components/lists/rowUpgrades";
import { useScrollCalm } from "@/components/lists/useScrollCalm";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { withListRowKey } from "@/lib/lists/listRowKey";

const LOAD_MORE_THRESHOLD = 2;
const LIST_END_PADDING = 24;
const VIEW_LIST_MVCP = { data: true };

export interface ViewListProps<TItem> {
  testID: string;
  label: string;
  items: ReadonlyArray<TItem>;
  keyOf: (item: TItem) => string;
  typeOf?: (item: TItem) => string;
  estimatedItemSize: number;
  estimateOf?: (item: TItem) => number | undefined;
  header?: ReactElement;
  empty?: ReactElement | null;
  footer?: ReactNode;
  loadingMore?: boolean;
  extraData?: unknown;
  onEndReached?: () => void;
  renderItem: (item: TItem) => ReactElement;
}

export const ViewList = <TItem,>({
  testID,
  label,
  items,
  keyOf,
  typeOf,
  estimatedItemSize,
  estimateOf,
  header,
  empty = null,
  footer = null,
  loadingMore = false,
  extraData,
  onEndReached,
  renderItem,
}: ViewListProps<TItem>) => {
  const tabBarInset = useTabBarInset();
  const { calm, calmHandlers } = useScrollCalm();

  return (
    <RowUpgradesProvider ready={items.length > 0 && calm}>
      <LegendList
        {...calmHandlers}
        testID={testID}
        accessibilityLabel={label}
        data={items}
        extraData={extraData}
        recycleItems
        estimatedItemSize={estimatedItemSize}
        getEstimatedItemSize={estimateOf}
        maintainVisibleContentPosition={VIEW_LIST_MVCP}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        scrollIndicatorInsets={{ bottom: tabBarInset }}
        keyExtractor={keyOf}
        getItemType={typeOf}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          <View style={{ paddingBottom: LIST_END_PADDING + tabBarInset }}>
            {footer}
            {loadingMore && items.length > 0 ? <ListFooterSpinner /> : null}
          </View>
        }
        onEndReached={onEndReached}
        onEndReachedThreshold={LOAD_MORE_THRESHOLD}
        renderItem={withListRowKey(keyOf, ({ item }) => renderItem(item))}
      />
    </RowUpgradesProvider>
  );
};
