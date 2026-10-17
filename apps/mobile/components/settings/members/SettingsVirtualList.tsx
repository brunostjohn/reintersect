import type { ReactElement } from "react";
import { LegendList } from "@legendapp/list/react-native";
import { useMemo } from "react";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { CardCell } from "@/components/lists/CardCell";
import { cardEdge } from "@/components/lists/cardSectionItems";
import { RowUpgradesProvider } from "@/components/lists/rowUpgrades";
import { useScrollCalm } from "@/components/lists/useScrollCalm";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { withListRowKey } from "@/lib/lists/listRowKey";

const LOAD_MORE_THRESHOLD = 2;
const LIST_BOTTOM_PADDING = 48;
const SETTINGS_CARD_ROW_ESTIMATE = 60;

interface KeyedItem {
  readonly key: string;
  readonly kind: string;
}

const settingsItemKey = <TItem extends KeyedItem>(item: TItem) => item.key;

export interface SettingsVirtualListProps<TItem extends KeyedItem> {
  testID: string;
  label: string;
  items: ReadonlyArray<TItem>;
  header: ReactElement;
  empty: ReactElement | null;
  loadingMore: boolean;
  extraData?: unknown;
  onEndReached?: () => void;
  renderRow: (item: TItem) => ReactElement;
}

export const SettingsVirtualList = <TItem extends KeyedItem>({
  testID,
  label,
  items,
  header,
  empty,
  loadingMore,
  extraData,
  onEndReached,
  renderRow,
}: SettingsVirtualListProps<TItem>) => {
  const tabBarInset = useTabBarInset();
  const { calm, calmHandlers } = useScrollCalm();
  const listExtraData = useMemo(() => [extraData, items], [extraData, items]);

  return (
    <RowUpgradesProvider ready={items.length > 0 && calm}>
      <LegendList
        {...calmHandlers}
        testID={testID}
        accessibilityLabel={label}
        data={items}
        extraData={listExtraData}
        recycleItems
        estimatedItemSize={SETTINGS_CARD_ROW_ESTIMATE}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: LIST_BOTTOM_PADDING + tabBarInset }}
        scrollIndicatorInsets={{ bottom: tabBarInset }}
        keyExtractor={settingsItemKey}
        getItemType={(item) => item.kind}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={loadingMore && items.length > 0 ? <ListFooterSpinner /> : null}
        onEndReached={onEndReached}
        onEndReachedThreshold={LOAD_MORE_THRESHOLD}
        renderItem={withListRowKey<TItem>(settingsItemKey, ({ item, index, data }) => (
          <CardCell edge={cardEdge(index, data.length)} divided>
            {renderRow(item)}
          </CardCell>
        ))}
      />
    </RowUpgradesProvider>
  );
};
