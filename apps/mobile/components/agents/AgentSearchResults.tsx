import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { FlashList } from "@shopify/flash-list";
import { Search } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import { AgentConversationRow } from "@/components/agents/AgentConversationRow";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { useFavouriteActions } from "@/hooks/useFavouriteActions";
import { useMe } from "@/hooks/useMe";
import { captureMobileEvent } from "@/lib/analytics";

const SEARCH_RESULT_LIMIT = 50;
const SEARCH_TERM_LIMIT = 100;
const SEARCH_TRACK_MIN_LENGTH = 2;

export interface AgentSearchResultsProps {
  term: string;
  onRetry: () => void;
}

export const AgentSearchResults = ({ term, onRetry }: AgentSearchResultsProps) => {
  const { me } = useMe();
  const favourites = useFavouriteActions();
  const search = term.slice(0, SEARCH_TERM_LIMIT).trim();
  const [matches, details] = useQuery(
    queries.ai.searchConversations({ search, limit: SEARCH_RESULT_LIMIT }),
  );
  const ids = matches.map((match) => match.id);
  const [rows] = useQuery(ids.length > 0 ? queries.ai.conversationsByIds({ ids }) : undefined);
  const results = ids.flatMap((id) => rows?.filter((row) => row.id === id) ?? []);
  const settled = details.type === "complete";
  const tracked = useRef(new Set<string>());

  useEffect(() => {
    if (!settled || search.length < SEARCH_TRACK_MIN_LENGTH || tracked.current.has(search)) return;

    tracked.current.add(search);
    captureMobileEvent("search_performed", {
      filter: "agent_conversations",
      query_length: search.length,
      result_count: matches.length,
      search_mode: "instant",
      search_surface: "agent_conversations",
    });
  }, [settled, search, matches.length]);

  const renderEmpty = () => {
    if (details.type === "error")
      return (
        <ListError
          message={m.agents_search_failed_title()}
          action={{ label: m.common_actions_retry(), onPress: onRetry }}
        />
      );
    if (!settled || matches.length > 0)
      return (
        <View className="items-center py-20">
          <ActivityIndicator />
        </View>
      );
    return (
      <EmptyState
        icon={Search}
        message={m.agents_search_no_results_title({ query: search })}
        detail={m.agents_search_no_results_body()}
      />
    );
  };

  return (
    <FlashList
      testID="agentConversationSearchResults"
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      data={results}
      keyExtractor={(conversation) => conversation.id}
      contentContainerStyle={{ paddingBottom: 24 }}
      ListEmptyComponent={renderEmpty()}
      renderItem={({ item }) => (
        <AgentConversationRow conversation={item} myMemberId={me?.id} favourites={favourites} />
      )}
    />
  );
};
