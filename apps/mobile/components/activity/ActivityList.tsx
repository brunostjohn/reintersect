import type { ActivityItemRow } from "@reintersect/zero";
import type { ActivityRowContext } from "./ActivityRow";
import type { ActivityTab } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { ACTIVITY_PAGE_SIZE, getActivityNeedsYouPageQuery, queries } from "@reintersect/zero";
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
import { useActivityPrefetch } from "./useActivityPrefetch";

const LOAD_MORE_THRESHOLD = 2;

const LIST_BOTTOM_PADDING = 8;

const ALL_DONE_WORTH_KNOWING_LIMIT = 10;

const LIST_GUTTER = 8;

const ACTIVITY_ROW_ESTIMATE = 50;

const ACTIVITY_MVCP = { data: true };

const rowKey = (row: ActivityItemRow) => row.id;

export interface ActivityListProps {
  tab: ActivityTab;
  keepSeenSince: number;
  bottomInset: number;
  context: ActivityRowContext;
  onShowTab: (tab: ActivityTab) => void;
}

export const ActivityList = ({
  tab,
  keepSeenSince,
  bottomInset,
  context,
  onShowTab,
}: ActivityListProps) => {
  const restingScroll = useRestingScrollTop();
  const edge = useHeaderEdgeScroll(restingScroll.scrollRef);
  const needsYou = useGrowPagination({
    pageSize: ACTIVITY_PAGE_SIZE,
    query: (limit) => getActivityNeedsYouPageQuery({ limit, dir: "backward", start: null }),
  });
  const worthKnowing = useGrowPagination({
    pageSize: ACTIVITY_PAGE_SIZE,
    query: (limit) =>
      queries.activity.worthKnowing({ limit, dir: "backward", start: null, keepSeenSince }),
  });
  const { details, growing, requestMore, rows } = tab === "needsYou" ? needsYou : worthKnowing;
  const loaded: ReadonlyArray<ActivityItemRow> = rows ?? [];
  const prefetch = useActivityPrefetch({ needsYou: needsYou.rows, shown: loaded });
  const worthRows = worthKnowing.rows ?? [];
  const worthSettled = worthRows.length > 0 || worthKnowing.details?.type !== "unknown";
  const complete = details?.type === "complete" && (tab === "worthKnowing" || worthSettled);
  const worthLeft = Math.min(worthRows.length, ALL_DONE_WORTH_KNOWING_LIMIT);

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

    return (
      <ActivityAllDone
        tab={tab}
        worthKnowing={worthLeft}
        onShowWorthKnowing={() => onShowTab("worthKnowing")}
      />
    );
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
