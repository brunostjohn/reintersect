import type { ReactElement, ReactNode } from "react";
import type { ScrollView } from "react-native";
import type { KeyedListItem } from "@/components/lists/types";
import { LegendList } from "@legendapp/list/react-native";
import { Stack } from "expo-router";
import { useRef } from "react";
import { View } from "react-native";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { useHeaderEdgeScroll } from "@/components/native/useHeaderEdgeScroll";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { SettingsHeading } from "./SettingsScaffold";
import { useResetScroll, useSettingsChrome } from "./useSettingsChrome";

const LOAD_MORE_THRESHOLD = 2;
const LIST_BOTTOM_PADDING = 48;
const SEARCH_BOTTOM_PADDING = 112;
const SETTINGS_ROW_ESTIMATE = 52;

const settingsItemKey = <TItem extends KeyedListItem>(item: TItem) => item.key;

export interface SettingsListProps<TItem extends KeyedListItem> {
  title: string;
  testID?: string;
  accessibilityLabel?: string;
  backDisabled?: boolean;
  index?: boolean;
  heading?: ReactNode;
  trailingActions?: number;
  resetScrollOn?: string;
  searchField?: boolean;
  items: ReadonlyArray<TItem>;
  header?: ReactElement | null;
  footer?: ReactElement | null;
  empty?: ReactElement | null;
  loadingMore?: boolean;
  extraData?: unknown;
  onEndReached?: () => void;
  renderItem: (item: TItem) => ReactElement | null;
}

export const SettingsList = <TItem extends KeyedListItem>({
  title,
  testID,
  accessibilityLabel,
  backDisabled = false,
  index = false,
  heading,
  trailingActions = 0,
  resetScrollOn,
  searchField = false,
  items,
  header = null,
  footer = null,
  empty = null,
  loadingMore = false,
  extraData,
  onEndReached,
  renderItem,
}: SettingsListProps<TItem>) => {
  const scrollRef = useRef<ScrollView>(null);
  const edge = useHeaderEdgeScroll(scrollRef);
  const chrome = useSettingsChrome({
    title,
    index,
    backDisabled,
    offset: edge.offset,
    trailingActions,
  });
  const tabBarInset = useTabBarInset();
  const bottomPadding = searchField ? SEARCH_BOTTOM_PADDING : LIST_BOTTOM_PADDING;

  useResetScroll({
    resetOn: resetScrollOn,
    headerHeight: chrome.headerHeight,
    scrollToTop: (y) => scrollRef.current?.scrollTo({ animated: false, y }),
  });

  return (
    <>
      <Stack.Screen options={chrome.screenOptions} />
      <LegendList
        refScrollView={edge.ref}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        data={items}
        extraData={extraData}
        recycleItems
        estimatedItemSize={SETTINGS_ROW_ESTIMATE}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        scrollToOverflowEnabled
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: bottomPadding + tabBarInset }}
        scrollIndicatorInsets={{ bottom: tabBarInset }}
        scrollEventThrottle={16}
        keyExtractor={settingsItemKey}
        getItemType={(item) => item.kind}
        renderItem={withListRowKey<TItem>(settingsItemKey, ({ item }) => renderItem(item))}
        ListHeaderComponent={
          index ? (
            <>
              <View onLayout={chrome.onHeadingLayout}>
                {heading ?? <SettingsHeading title={title} />}
              </View>
              {header}
            </>
          ) : (
            header
          )
        }
        ListEmptyComponent={empty}
        ListFooterComponent={
          <>
            {loadingMore && items.length > 0 ? <ListFooterSpinner /> : null}
            {footer}
          </>
        }
        onEndReached={onEndReached}
        onEndReachedThreshold={LOAD_MORE_THRESHOLD}
      />
      <HeaderEdgeDepth top={chrome.headerHeight} depth={edge.depth} />
    </>
  );
};
