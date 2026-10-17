import type { ReactElement } from "react";
import type { PersonRowContext } from "./PersonListRow";
import type { PeopleSectionKey } from "./personRanking";
import type { PeopleAllItem } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Skeleton, Text } from "@reintersect/ui-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AllListError } from "@/components/circlesAll/AllListError";
import {
  AllListSectionHeader,
  allListSectionHeaderSize,
} from "@/components/circlesAll/AllListSectionHeader";
import { BULK_BAR_CLEARANCE } from "@/components/circlesAll/BulkBar";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { useVisiblePrefetch } from "@/lib/prefetch/usePrefetch";
import { PersonListRow } from "./PersonListRow";
import { peopleAllItemPrefetchJob } from "./peopleAllPrefetch";

const LIST_BOTTOM_PADDING = 24;
const PERSON_ROW_ESTIMATE = 44;
const PLACEHOLDER_HEIGHT = 40;
const PLACEHOLDER_STYLE = { height: PLACEHOLDER_HEIGHT };

const SECTION_LABELS: Record<PeopleSectionKey, () => string> = {
  needsYou: m.people_all_section_needs_you,
  recent: m.people_all_section_recent,
  quiet: m.people_all_section_quiet,
  everyone: m.people_all_section_everyone,
};

const itemKey = (item: PeopleAllItem, index: number) =>
  item.kind === "header" && index === 0 ? `${item.key}:first` : item.key;

const fixedItemSize = (item: PeopleAllItem, index: number) => {
  if (item.kind === "header") return allListSectionHeaderSize(index === 0);
  if (item.kind === "placeholder") return PLACEHOLDER_HEIGHT;

  return undefined;
};

export interface PeopleAllListProps {
  items: ReadonlyArray<PeopleAllItem>;
  context: PersonRowContext;
  selectedIds: ReadonlySet<string>;
  query: string;
  growing: boolean;
  empty: ReactElement | null;
  onToggleQuiet: () => void;
  onEndReached: () => void;
  onRetryEveryone: () => void;
}

export const PeopleAllList = ({
  items,
  context,
  selectedIds,
  query,
  growing,
  empty,
  onToggleQuiet,
  onEndReached,
  onRetryEveryone,
}: PeopleAllListProps) => {
  const { bottom } = useSafeAreaInsets();
  const prefetch = useVisiblePrefetch((item: PeopleAllItem) =>
    peopleAllItemPrefetchJob(item, context.selecting),
  );
  const clearance = context.selecting ? BULK_BAR_CLEARANCE : LIST_BOTTOM_PADDING;
  const rowData = useMemo(
    () => ({ items, context, selectedIds, query, onToggleQuiet, onRetryEveryone }),
    [items, context, selectedIds, query, onToggleQuiet, onRetryEveryone],
  );

  const renderItem = ({ item, index }: { item: PeopleAllItem; index: number }) => {
    if (item.kind === "header") {
      const { quiet } = item;

      return (
        <AllListSectionHeader
          key={item.key}
          testID={`peopleSection-${item.section}`}
          label={SECTION_LABELS[item.section]()}
          count={item.count}
          first={index === 0}
          toggle={
            quiet === null
              ? undefined
              : {
                  expanded: quiet.expanded,
                  label: quiet.expanded
                    ? m.people_all_hide_quiet()
                    : m.people_all_show_quiet({ count: quiet.count }),
                  onPress: onToggleQuiet,
                }
          }
        />
      );
    }

    if (item.kind === "everyoneFailed") {
      return <AllListError message={m.people_all_load_failed()} onRetry={onRetryEveryone} />;
    }

    if (item.kind === "placeholder") {
      return (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="flex-row items-center gap-3"
          style={PLACEHOLDER_STYLE}
        >
          <Skeleton className="size-5 shrink-0 rounded-full" />
          <Skeleton className="h-4 w-32" />
        </View>
      );
    }

    if (item.kind === "noResults") {
      return (
        <Text className="text-muted-foreground text-sm">{m.people_all_no_results({ query })}</Text>
      );
    }

    return (
      <PersonListRow
        entry={item.entry}
        selected={selectedIds.has(item.entry.signal.personId)}
        context={context}
      />
    );
  };

  return (
    <LegendList
      testID="peopleAllList"
      data={items}
      extraData={rowData}
      keyExtractor={itemKey}
      getItemType={(item) => item.kind}
      getFixedItemSize={fixedItemSize}
      renderItem={withListRowKey(itemKey, renderItem)}
      recycleItems
      estimatedItemSize={PERSON_ROW_ESTIMATE}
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
