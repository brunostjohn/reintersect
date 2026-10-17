import type { ReactElement } from "react";
import type { CircleRowContext } from "./CircleListRow";
import type { CircleSectionKey } from "./circleRanking";
import type { CirclesAllItem } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useMemo } from "react";
import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { useVisiblePrefetch } from "@/lib/prefetch/usePrefetch";
import { AllListError } from "./AllListError";
import { AllListSectionHeader, allListSectionHeaderSize } from "./AllListSectionHeader";
import { BULK_BAR_CLEARANCE } from "./BulkBar";
import { CircleListRow } from "./CircleListRow";
import { circlesAllItemPrefetchJob } from "./circlesAllPrefetch";

const LIST_BOTTOM_PADDING = 24;
const CIRCLE_ROW_ESTIMATE = 44;

const SECTION_LABELS: Record<CircleSectionKey, () => string> = {
  needsYou: m.circles_all_section_needs_you,
  active: m.circles_all_section_active,
  quiet: m.circles_all_section_quiet,
  external: m.connect_sidebar_section_external,
  discover: m.circles_all_section_discover,
};

const fixedItemSize = (item: CirclesAllItem, index: number) =>
  item.kind === "header" ? allListSectionHeaderSize(index === 0) : undefined;

const itemKey = (item: CirclesAllItem, index: number) =>
  item.kind === "header" && index === 0 ? `${item.key}:first` : item.key;

export interface CirclesAllListProps {
  items: ReadonlyArray<CirclesAllItem>;
  context: CircleRowContext;
  selectedIds: ReadonlySet<string>;
  growing: boolean;
  empty: ReactElement | null;
  onToggleQuiet: () => void;
  onEndReached: () => void;
  onRetryDiscover: () => void;
  onShowMoreDiscover: () => void;
}

export const CirclesAllList = ({
  items,
  context,
  selectedIds,
  growing,
  empty,
  onToggleQuiet,
  onEndReached,
  onRetryDiscover,
  onShowMoreDiscover,
}: CirclesAllListProps) => {
  const { bottom } = useSafeAreaInsets();
  const prefetch = useVisiblePrefetch((item: CirclesAllItem) =>
    circlesAllItemPrefetchJob(item, context),
  );
  const clearance = context.selecting ? BULK_BAR_CLEARANCE : LIST_BOTTOM_PADDING;
  const rowData = useMemo(
    () => ({ items, context, selectedIds, onToggleQuiet, onRetryDiscover, onShowMoreDiscover }),
    [items, context, selectedIds, onToggleQuiet, onRetryDiscover, onShowMoreDiscover],
  );

  const renderItem = ({ item, index }: { item: CirclesAllItem; index: number }) => {
    if (item.kind === "header") {
      const { quiet } = item;

      return (
        <AllListSectionHeader
          key={item.key}
          testID={`circlesSection-${item.section}`}
          label={SECTION_LABELS[item.section]()}
          count={item.count}
          first={index === 0}
          toggle={
            quiet === null
              ? undefined
              : {
                  expanded: quiet.expanded,
                  label: quiet.expanded
                    ? m.circles_all_hide_quiet()
                    : m.circles_all_show_quiet({ count: quiet.count }),
                  onPress: onToggleQuiet,
                }
          }
        />
      );
    }

    if (item.kind === "discoverFailed") {
      return <AllListError message={m.circles_all_load_failed()} onRetry={onRetryDiscover} />;
    }

    if (item.kind === "discoverMore") {
      return (
        <Pressable
          accessibilityRole="button"
          onPress={onShowMoreDiscover}
          className="-ml-2 h-8 self-start justify-center rounded-md px-2 active:bg-muted/50"
        >
          <Text className="text-[13px] text-muted-foreground">{m.circles_all_show_more()}</Text>
        </Pressable>
      );
    }

    const { teamId } = item.entry.signal;

    return (
      <CircleListRow entry={item.entry} selected={selectedIds.has(teamId)} context={context} />
    );
  };

  return (
    <LegendList
      testID="circlesAllList"
      data={items}
      extraData={rowData}
      keyExtractor={itemKey}
      getItemType={(item) => item.kind}
      getFixedItemSize={fixedItemSize}
      renderItem={withListRowKey(itemKey, renderItem)}
      recycleItems
      estimatedItemSize={CIRCLE_ROW_ESTIMATE}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 8,
        paddingBottom: bottom + clearance,
      }}
      onEndReachedThreshold={0.5}
      onEndReached={onEndReached}
      ListEmptyComponent={empty}
      ListFooterComponent={growing ? <ListFooterSpinner /> : null}
      onViewableItemsChanged={prefetch.onViewableItemsChanged}
      viewabilityConfig={prefetch.viewabilityConfig}
    />
  );
};
