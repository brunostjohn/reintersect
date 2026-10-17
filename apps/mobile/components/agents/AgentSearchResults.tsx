import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useMemo } from "react";
import { AgentConversationRow } from "@/components/agents/AgentConversationRow";
import { ListMessage } from "@/components/agents/list/ListMessage";
import { useAgentConversationSearch } from "@/components/agents/list/useAgentConversationSearch";
import { useAgentRowContext } from "@/components/agents/list/useAgentRowContext";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { ListRowKeyContext } from "@/lib/lists/listRowKey";

const LIST_GUTTER = 4;
const LIST_BOTTOM_PADDING = 24;
const AGENT_ROW_ESTIMATE = 64;

export interface AgentSearchResultsProps {
  term: string;
}

export const AgentSearchResults = ({ term }: AgentSearchResultsProps) => {
  const { context, savedIds } = useAgentRowContext();
  const tabBarInset = useTabBarInset();
  const search = useAgentConversationSearch(term);
  const [rows] = useQuery(
    search.ids.length > 0 ? queries.ai.conversationsByIds({ ids: [...search.ids] }) : undefined,
  );
  const results = Array.filterMap(search.ids, (id) =>
    Array.findFirst(rows ?? [], (conversation) => conversation.id === id),
  );
  const rowData = useMemo(() => ({ context, savedIds }), [context, savedIds]);

  const renderEmpty = () => {
    if (search.failed) {
      return (
        <ListMessage
          tone="error"
          title={m.agents_search_failed_title()}
          body={m.agents_search_failed_body()}
          action={{ label: m.common_actions_try_again(), onPress: search.retry }}
        />
      );
    }
    if (!search.settled || search.ids.length > 0) return null;

    return (
      <ListMessage
        title={m.agents_search_no_results_title({ query: term })}
        body={m.agents_search_no_results_body()}
      />
    );
  };

  return (
    <LegendList
      testID="agentConversationSearchResults"
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      data={results}
      extraData={rowData}
      keyExtractor={(conversation) => conversation.id}
      recycleItems
      estimatedItemSize={AGENT_ROW_ESTIMATE}
      contentContainerStyle={{
        paddingHorizontal: LIST_GUTTER,
        paddingBottom: LIST_BOTTOM_PADDING + tabBarInset,
      }}
      scrollIndicatorInsets={{ bottom: tabBarInset }}
      ListEmptyComponent={renderEmpty()}
      renderItem={({ item }) => (
        <ListRowKeyContext.Provider value={item.id}>
          <AgentConversationRow
            conversation={item}
            context={context}
            saved={savedIds.has(item.id)}
          />
        </ListRowKeyContext.Provider>
      )}
    />
  );
};
