import type { ReactElement } from "react";
import type { PublicLinkListItem, PublicLinksListState, PublicLinksSettingsSurface } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { cn, Skeleton } from "@reintersect/ui-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import { useNow } from "@/components/calls/useNow";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { InsetGroup } from "@/components/native/InsetGroup";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { PublicLinkRow } from "./PublicLinkRow";
import { PUBLIC_LINK_TIME_TICK_MS } from "./publicLinkTime";

const SKELETON_ROWS = ["first", "second", "third"];
const LOAD_MORE_THRESHOLD = 2;
const LIST_BOTTOM_PADDING = 48;
const ROW_ESTIMATE = 56;
const NO_ITEMS: ReadonlyArray<PublicLinkListItem> = [];

const linkItemKey = (item: PublicLinkListItem) => `${item.kind}-${item.id}`;

const PublicLinkRowSkeleton = () => (
  <View className="min-h-14 flex-row items-center gap-3 px-4 py-3">
    <Skeleton className="size-8 rounded-md" />
    <View className="min-w-0 flex-1 gap-1.5">
      <Skeleton className="h-3.5 w-48 max-w-full rounded-md" />
      <Skeleton className="h-3 w-64 max-w-full rounded-md" />
    </View>
  </View>
);

interface PublicLinksListStateRowProps {
  list: PublicLinksListState;
  emptyTitle: string;
  emptyBody: string;
}

const PublicLinksListStateRow = ({ list, emptyTitle, emptyBody }: PublicLinksListStateRowProps) => {
  if (list.status === "loading") {
    return (
      <View
        testID="publicLinksLoading"
        accessible
        accessibilityLabel={m.public_links_settings_loading()}
        accessibilityState={{ busy: true }}
      >
        {SKELETON_ROWS.map((row) => (
          <PublicLinkRowSkeleton key={row} />
        ))}
      </View>
    );
  }
  if (list.status === "failed") {
    return <SettingsMessageRow tone="destructive" title={m.public_links_settings_load_failed()} />;
  }

  return <SettingsMessageRow tone="secondary" title={emptyTitle} description={emptyBody} />;
};

export interface PublicLinksListProps {
  testID: string;
  header: ReactElement;
  list: PublicLinksListState | null;
  emptyTitle: string;
  emptyBody: string;
  surface: PublicLinksSettingsSurface;
  showSharer?: boolean;
  onStop: (item: PublicLinkListItem) => void;
}

export const PublicLinksList = ({
  testID,
  header,
  list,
  emptyTitle,
  emptyBody,
  surface,
  showSharer = false,
  onStop,
}: PublicLinksListProps) => {
  const nowMs = useNow(PUBLIC_LINK_TIME_TICK_MS);
  const items = list?.items ?? NO_ITEMS;
  const rowInputs = useMemo(
    () => ({ nowMs, items, surface, showSharer, onStop }),
    [nowMs, items, surface, showSharer, onStop],
  );

  return (
    <LegendList
      testID={testID}
      data={items}
      extraData={rowInputs}
      estimatedItemSize={ROW_ESTIMATE}
      recycleItems
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: LIST_BOTTOM_PADDING }}
      keyExtractor={linkItemKey}
      ListHeaderComponent={header}
      ListEmptyComponent={
        list === null ? null : (
          <InsetGroup className="mt-0">
            <PublicLinksListStateRow list={list} emptyTitle={emptyTitle} emptyBody={emptyBody} />
          </InsetGroup>
        )
      }
      ListFooterComponent={list?.loadingMore && items.length > 0 ? <ListFooterSpinner /> : null}
      onEndReached={list?.loadMore}
      onEndReachedThreshold={LOAD_MORE_THRESHOLD}
      renderItem={withListRowKey(linkItemKey, ({ item, index }) => {
        const last = index === items.length - 1;

        return (
          <View
            className={cn(
              "mx-4 overflow-hidden border-border border-x",
              index === 0 && "rounded-t-xl border-t",
              last && "rounded-b-xl border-b",
            )}
          >
            <PublicLinkRow
              item={item}
              nowMs={nowMs}
              surface={surface}
              showSharer={showSharer}
              separator={!last}
              onStop={onStop}
            />
          </View>
        );
      })}
    />
  );
};
