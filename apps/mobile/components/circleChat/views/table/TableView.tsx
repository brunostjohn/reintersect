import type { StatusChip } from "@/components/chat/model/types";
import type { CircleViewScope } from "@/components/circleChat/views/shared/CircleViewPane";
import type { ConversationTable } from "./useConversationTable";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ConversationsEmpty } from "@/components/circleChat/views/conversations/ConversationsEmpty";
import { ConversationsFilterSheet } from "@/components/circleChat/views/conversations/ConversationsFilterSheet";
import { FiltersButton } from "@/components/circleChat/views/conversations/ConversationsToolbar";
import {
  conversationsFilterCount,
  NO_CONVERSATIONS_FILTERS,
} from "@/components/circleChat/views/conversations/conversationsFilters";
import { StatusWhySheet } from "@/components/circleChat/views/shared/StatusWhySheet";
import { ViewList } from "@/components/circleChat/views/shared/ViewList";
import {
  CircleViewPlaceholder,
  ViewLoadError,
} from "@/components/circleChat/views/shared/ViewMessage";
import { ViewSearchBar } from "@/components/circleChat/views/shared/ViewSearchBar";
import { TableListRow } from "./TableListRow";
import { TableSortMenu } from "./TableSortMenu";
import { CONVERSATION_TABLE_LIMIT_MAX, useConversationTable } from "./useConversationTable";

const TABLE_ROW_ESTIMATE = 52;

interface TableToolbarProps {
  table: ConversationTable;
  onFilters: () => void;
}

const TableToolbar = ({ table, onFilters }: TableToolbarProps) => (
  <View className="flex-row items-center justify-end gap-1 bg-background px-3 pt-2 pb-1">
    <FiltersButton count={conversationsFilterCount(table.filters)} onPress={onFilters} />
    <TableSortMenu sort={table.sort} onSort={table.setSort} />
  </View>
);

const TableEmpty = ({ table }: Pick<TableToolbarProps, "table">) => {
  if (table.loadState === "error") {
    return (
      <ViewLoadError message={m.circle_chat_views_table_load_failed()} onRetry={table.retry} />
    );
  }
  if (table.loadState === "noMatch") {
    return (
      <ConversationsEmpty
        kind="filtered"
        onClearFilters={() => table.setFilters(NO_CONVERSATIONS_FILTERS)}
      />
    );
  }

  return table.loadState === "empty" ? <CircleViewPlaceholder view="table" /> : null;
};

export interface TableViewProps {
  scope: CircleViewScope;
}

export const TableView = ({ scope }: TableViewProps) => {
  const router = useRouter();
  const table = useConversationTable(scope);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [why, setWhy] = useState<StatusChip | null>(null);

  const openConversation = (postId: string) =>
    router.push({ pathname: "/conversation/[id]", params: { id: postId } });

  return (
    <>
      <ViewSearchBar
        searchRef={table.searchRef}
        placeholder={m.circle_chat_views_conversations_search_placeholder()}
        onChangeText={table.setQuery}
      />
      <ViewList
        testID="circleTable"
        label={m.circle_chat_shell_nav_table()}
        items={table.loadState === "ready" ? table.items : []}
        keyOf={({ card }) => card.postId}
        estimatedItemSize={TABLE_ROW_ESTIMATE}
        header={
          table.loadState === "empty" ? undefined : (
            <TableToolbar table={table} onFilters={() => setFiltersOpen(true)} />
          )
        }
        empty={<TableEmpty table={table} />}
        footer={
          table.capped ? (
            <Text className="mx-3 px-2.5 py-3 text-muted-foreground text-xs leading-4">
              {m.circle_chat_views_table_capped({ count: CONVERSATION_TABLE_LIMIT_MAX })}
            </Text>
          ) : null
        }
        loadingMore={table.loadingMore}
        extraData={table.now}
        onEndReached={table.requestMore}
        renderItem={(item) => (
          <TableListRow item={item} now={table.now} onOpen={openConversation} onStatus={setWhy} />
        )}
      />
      <ConversationsFilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={table.filters}
        statuses={table.statuses}
        onChange={table.setFilters}
      />
      <StatusWhySheet status={why} onClose={() => setWhy(null)} />
    </>
  );
};
