import type { AgentConversationFilter } from "@reintersect/zero";
import type { AgentListEntry } from "@/components/agents/agentListEntries";
import type { PrefetchJob } from "@/lib/prefetch/types";
import type { AgentListConversation } from "./types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { AGENT_CONVERSATIONS_PAGE_SIZE } from "@reintersect/zero";
import { Array } from "effect";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { AgentConversationRow } from "@/components/agents/AgentConversationRow";
import { buildAgentListEntries } from "@/components/agents/agentListEntries";
import { agentListPageQuery, COUNTED_AGENT_FILTERS } from "@/components/agents/agentListQueries";
import { ListFooterSpinner } from "@/components/ListFooterSpinner";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useTabReselect } from "@/components/tabBar/useTabReselect";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useGrowPagination } from "@/hooks/useGrowPagination";
import { useRestingScrollTop } from "@/hooks/useRestingScrollTop";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { agentConversationPrefetchJob } from "@/lib/prefetch/destinations/agentConversation";
import { PREFETCH_TTL } from "@/lib/prefetch/types";
import { usePrefetch } from "@/lib/prefetch/usePrefetch";
import { ListMessage } from "./ListMessage";
import {
  RECENCY_GROUP_FIRST_HEIGHT,
  RECENCY_GROUP_LATER_HEIGHT,
  RecencyGroupLabel,
} from "./RecencyGroupLabel";
import { useAgentRowContext } from "./useAgentRowContext";
import { useFocusedVisiblePrefetch } from "./useFocusedVisiblePrefetch";

const LIST_GUTTER = 4;
const LIST_BOTTOM_PADDING = 24;
const LOAD_MORE_THRESHOLD = 0.5;
const AGENT_ROW_ESTIMATE = 64;
const AGENT_LIST_MVCP = { data: true };

const GROUP_LABEL_HEIGHT = { first: RECENCY_GROUP_FIRST_HEIGHT, later: RECENCY_GROUP_LATER_HEIGHT };

const NO_CONVERSATIONS: ReadonlyArray<AgentListConversation> = [];

const AGENT_FILTERS: ReadonlyArray<AgentConversationFilter | null> = [
  null,
  ...COUNTED_AGENT_FILTERS,
  "archived",
];

const FILTER_PAGE_PRELOAD = { ttl: PREFETCH_TTL.background };

const filterPageJob = (filter: AgentConversationFilter | null): PrefetchJob => ({
  key: `agent-list:${filter ?? "all"}`,
  priority: "background",
  run: (zero) => [
    zero.preload(
      agentListPageQuery({ filter, limit: AGENT_CONVERSATIONS_PAGE_SIZE }),
      FILTER_PAGE_PRELOAD,
    ),
  ],
});

const visibleJobOf = (entry: AgentListEntry<AgentListConversation>) =>
  entry.kind === "row"
    ? agentConversationPrefetchJob(
        {
          conversationId: entry.conversation.id,
          conversationType: entry.conversation.conversationType,
        },
        "visible",
      )
    : null;

const groupLabelHeight = (first: boolean) =>
  first ? GROUP_LABEL_HEIGHT.first : GROUP_LABEL_HEIGHT.later;

const fixedEntrySize = (entry: AgentListEntry<AgentListConversation>) =>
  entry.kind === "group" ? groupLabelHeight(entry.first) : undefined;

const entryKey = (entry: AgentListEntry<AgentListConversation>) =>
  entry.kind === "group" && entry.first ? `${entry.key}:first` : entry.key;

interface FilteredEmptyCopy {
  readonly title: string;
  readonly body: string;
}

const FILTERED_EMPTY_COPY: Record<
  AgentConversationFilter,
  (nounTitlePlural: string) => FilteredEmptyCopy
> = {
  running: (nounTitlePlural) => ({
    title: m.agents_list_empty_running_title(),
    body: m.agents_list_empty_running_body({ nounTitlePlural }),
  }),
  failed: () => ({
    title: m.agents_list_empty_failed_title(),
    body: m.agents_list_empty_failed_body(),
  }),
  sharedWithMe: () => ({
    title: m.agents_list_empty_shared_with_me_title(),
    body: m.agents_list_empty_shared_with_me_body(),
  }),
  sharedByMe: () => ({
    title: m.agents_list_empty_shared_by_me_title(),
    body: m.agents_list_empty_shared_by_me_body(),
  }),
  archived: () => ({
    title: m.agents_list_empty_archived_title(),
    body: m.agents_list_empty_archived_body(),
  }),
};

export interface AgentConversationListProps {
  filter: AgentConversationFilter | null;
  onClearFilter: () => void;
}

export const AgentConversationList = ({ filter, onClearFilter }: AgentConversationListProps) => {
  const router = useRouter();
  const noun = useAgentNoun();
  const { context, savedIds } = useAgentRowContext();
  const tabBarInset = useTabBarInset();
  const restingScroll = useRestingScrollTop();
  const visiblePrefetch = useFocusedVisiblePrefetch(visibleJobOf);
  const page = useGrowPagination({
    pageSize: AGENT_CONVERSATIONS_PAGE_SIZE,
    query: (limit) => agentListPageQuery({ filter, limit }),
  });
  const conversations = page.rows ?? NO_CONVERSATIONS;
  const entries = buildAgentListEntries(conversations, context.now);
  const rowData = useMemo(() => ({ context, savedIds }), [context, savedIds]);
  const failed = page.details.type === "error" && conversations.length === 0;

  usePrefetch(
    Array.map(
      Array.filter(AGENT_FILTERS, (other) => other !== filter),
      filterPageJob,
    ),
    page.details.type === "complete",
  );

  useTabReselect(() => restingScroll.scrollToTop({ animated: true }));

  const retry = () => {
    if (page.details.type === "error") page.details.retry();
  };

  const renderEmpty = () => {
    if (failed) {
      return (
        <ListMessage
          tone="error"
          title={m.agents_list_error_title()}
          action={{ label: m.common_actions_try_again(), onPress: retry }}
        />
      );
    }
    if (page.details.type !== "complete") return null;
    if (filter === null) {
      return (
        <ListMessage
          testID="agentConversationsEmptyState"
          title={m.agents_list_empty_title()}
          body={m.agents_list_empty_body()}
          action={{
            label: m.common_labels_new_conversation(),
            onPress: () => router.push("/agent"),
          }}
        />
      );
    }

    const copy = FILTERED_EMPTY_COPY[filter](noun.titlePlural);

    return (
      <ListMessage
        title={copy.title}
        body={copy.body}
        action={{ label: m.agents_all_show_all(), onPress: onClearFilter }}
      />
    );
  };

  return (
    <LegendList
      refScrollView={restingScroll.scrollRef}
      testID="agentConversationList"
      contentInsetAdjustmentBehavior="automatic"
      scrollEventThrottle={16}
      onScroll={restingScroll.onScroll}
      onScrollBeginDrag={restingScroll.onScrollBeginDrag}
      keyboardDismissMode="on-drag"
      data={entries}
      extraData={rowData}
      keyExtractor={entryKey}
      getItemType={(entry) => entry.kind}
      getFixedItemSize={fixedEntrySize}
      recycleItems
      estimatedItemSize={AGENT_ROW_ESTIMATE}
      maintainVisibleContentPosition={AGENT_LIST_MVCP}
      contentContainerStyle={{
        paddingHorizontal: LIST_GUTTER,
        paddingBottom: LIST_BOTTOM_PADDING + tabBarInset,
      }}
      scrollIndicatorInsets={{ bottom: tabBarInset }}
      onEndReachedThreshold={LOAD_MORE_THRESHOLD}
      onEndReached={page.requestMore}
      onViewableItemsChanged={visiblePrefetch.onViewableItemsChanged}
      viewabilityConfig={visiblePrefetch.viewabilityConfig}
      ListEmptyComponent={renderEmpty()}
      ListFooterComponent={page.growing ? <ListFooterSpinner /> : null}
      renderItem={withListRowKey(entryKey, ({ item }) =>
        item.kind === "group" ? (
          <RecencyGroupLabel group={item.group} first={item.first} />
        ) : (
          <AgentConversationRow
            conversation={item.conversation}
            context={context}
            saved={savedIds.has(item.conversation.id)}
          />
        ),
      )}
    />
  );
};
