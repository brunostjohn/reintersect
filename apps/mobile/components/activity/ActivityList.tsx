import type { ActivityItemRow } from "@reintersect/zero";
import type { ActivityRowContext } from "./ActivityRow";
import type { ActivityHeld } from "./activityHold";
import type { ActivityFilter } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Button, Text } from "@reintersect/ui-react-native";
import { ACTIVITY_PAGE_SIZE, getActivityListPageQuery, queries } from "@reintersect/zero";
import { useEffect } from "react";
import { View } from "react-native";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { useHeaderEdgeScroll } from "@/components/native/useHeaderEdgeScroll";
import { useTabReselect } from "@/components/tabBar/useTabReselect";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useRestingScrollTop } from "@/hooks/useRestingScrollTop";
import { useListChangeAnimation } from "@/lib/animateListChange";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { ActivityAllDone } from "./ActivityAllDone";
import { ActivityRow } from "./ActivityRow";
import { withHeldRows } from "./activityHold";
import { useActivityPrefetch } from "./useActivityPrefetch";

const LOAD_MORE_THRESHOLD = 2;

const LIST_BOTTOM_PADDING = 8;

const LIST_GUTTER = 8;

const ACTIVITY_ROW_ESTIMATE = 50;

const ACTIVITY_MVCP = { data: true };

const rowKey = (row: ActivityItemRow) => row.id;

export interface ActivityListProps {
  filter: ActivityFilter;
  held: ActivityHeld;
  bottomInset: number;
  context: ActivityRowContext;
  onShowAll: () => void;
  onDeletableRead: (deletable: boolean) => void;
}

export const ActivityList = ({
  filter,
  held,
  bottomInset,
  context,
  onShowAll,
  onDeletableRead,
}: ActivityListProps) => {
  const restingScroll = useRestingScrollTop();
  const edge = useHeaderEdgeScroll(restingScroll.scrollRef);
  const unread = filter === "unread";
  const { details, growing, requestMore, rows } = useGrowPagination({
    pageSize: ACTIVITY_PAGE_SIZE,
    query: (limit) => getActivityListPageQuery({ limit, dir: "backward", start: null, unread }),
  });
  const heldIds = [...held.keys()];
  const [retained] = useQuery(heldIds.length > 0 && queries.activity.retained({ ids: heldIds }));
  const loaded: ReadonlyArray<ActivityItemRow> = withHeldRows({
    loaded: rows ?? [],
    retained: retained ?? [],
    held,
  });
  const prefetch = useActivityPrefetch({ shown: loaded });
  const complete = details?.type === "complete";
  const deletableRead = loaded.some((row) => !(row.unread || row.hasOpenRequest));

  useEffect(() => onDeletableRead(deletableRead), [deletableRead, onDeletableRead]);

  useTabReselect(() => restingScroll.scrollToTop({ animated: true }));
  useListChangeAnimation(loaded.map(rowKey).join("|"), true);

  const empty = () => {
    if (details?.type === "error") {
      return (
        <View accessibilityRole="alert" className="items-start gap-2 px-2.5 py-6">
          <Text className="text-[13px] text-muted-foreground">{m.activity_load_failed()}</Text>
          <Button variant="ghost" size="sm" className="-ml-3.5" onPress={details.retry}>
            <Text className="text-[13px]">{m.common_actions_try_again()}</Text>
          </Button>
        </View>
      );
    }
    if (!complete) return null;

    return <ActivityAllDone filter={filter} onShowAll={onShowAll} />;
  };

  return (
    <>
      <LegendList
        refScrollView={edge.ref}
        testID="activityScreen"
        data={details?.type === "error" ? [] : loaded}
        extraData={context}
        recycleItems
        estimatedItemSize={ACTIVITY_ROW_ESTIMATE}
        maintainVisibleContentPosition={ACTIVITY_MVCP}
        contentInsetAdjustmentBehavior="automatic"
        scrollEventThrottle={16}
        scrollToOverflowEnabled
        onScroll={restingScroll.onScroll}
        onScrollBeginDrag={restingScroll.onScrollBeginDrag}
        contentContainerStyle={{
          paddingBottom: LIST_BOTTOM_PADDING + bottomInset,
          paddingHorizontal: LIST_GUTTER,
        }}
        scrollIndicatorInsets={{ bottom: bottomInset }}
        keyExtractor={rowKey}
        renderItem={withListRowKey(rowKey, ({ item }) => (
          <View className="pb-0.5">
            <ActivityRow row={item} context={context} />
          </View>
        ))}
        ListEmptyComponent={empty()}
        ListFooterComponent={growing && loaded.length > 0 ? <ListFooterSpinner /> : null}
        onEndReached={requestMore}
        onEndReachedThreshold={LOAD_MORE_THRESHOLD}
        onViewableItemsChanged={prefetch.onViewableItemsChanged}
        viewabilityConfig={prefetch.viewabilityConfig}
      />
      <HeaderEdgeDepth depth={edge.depth} />
    </>
  );
};
