import type { SearchGates, SearchScope } from "@/lib/meilisearch/types";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { looksLikeQuestion } from "@reintersect/effect/clientUtils";
import { Stack } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useRecentItems } from "@/components/search/RecentSearches";
import { ScopeChips } from "@/components/search/ScopeChips";
import { SearchAnswerCard } from "@/components/search/SearchAnswerCard";
import { SearchAsk } from "@/components/search/SearchAsk";
import { SearchListRow } from "@/components/search/SearchResults";
import { searchBodyItems } from "@/components/search/searchItems";
import {
  answersQuestion,
  useSearchAnswer,
  useSearchFeatures,
  useSearchResults,
} from "@/components/search/useSearch";
import { useSearchResultItems, useSearchRowContext } from "@/components/search/useSearchItems";
import { useSearchNavigation } from "@/components/search/useSearchNavigation";
import { useSearchPrefetch } from "@/components/search/useSearchPrefetch";
import { SearchToolbar } from "@/components/tabBar/SearchToolbar";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useRestingScrollTop } from "@/hooks/useRestingScrollTop";
import { SEARCH_SCOPES } from "@/lib/meilisearch/types";

const LIST_PADDING = { paddingBottom: 32 };
const SEARCH_ROW_ESTIMATE = 44;

const SCOPE_LABELS: Record<Exclude<SearchScope, "agentChats">, () => string> = {
  everything: m.palette_category_everything,
  conversations: m.palette_category_conversations,
  people: m.common_labels_people,
  circles: m.common_labels_circles,
  decisions: m.palette_category_decisions,
  files: m.palette_category_files,
  calls: m.palette_category_calls,
  links: m.palette_category_links,
};

interface ScopeOptionsInput {
  gates: SearchGates;
  agentChatsLabel: string;
}

const scopeOptions = ({ gates, agentChatsLabel }: ScopeOptionsInput) =>
  SEARCH_SCOPES.filter(
    (scope) => (scope !== "agentChats" || gates.agentChats) && (scope !== "calls" || gates.calls),
  ).map((scope) => ({
    scope,
    label: scope === "agentChats" ? agentChatsLabel : SCOPE_LABELS[scope](),
  }));

export default function SearchIndex() {
  const agentNoun = useAgentNoun();
  const features = useSearchFeatures();
  const [searchText, setSearchText] = useState("");
  const [selectedScope, setSelectedScope] = useState<SearchScope>("everything");
  const options = scopeOptions({ gates: features.gates, agentChatsLabel: agentNoun.titlePlural });
  const scope = options.some((option) => option.scope === selectedScope)
    ? selectedScope
    : "everything";
  const trimmed = searchText.trim();
  const results = useSearchResults({ text: trimmed, scope, gates: features.gates });
  const { open, recordSearch } = useSearchNavigation(results.query);
  const { answer, failed, question, retry } = useSearchAnswer({
    text: trimmed,
    enabled: features.answers && scope === "everything" && results.settled,
    memberId: results.memberId,
  });
  const searching = trimmed.length > 0;
  const showAsk = features.agents && searching;
  const askFirst = looksLikeQuestion(trimmed);
  const answerExpected =
    features.answers && scope === "everything" && !results.isError && answersQuestion(trimmed);
  const restingScroll = useRestingScrollTop();
  const shownQuery = useRef(results.query);
  const resultItems = useSearchResultItems(results.sections);
  const recents = useRecentItems({ open, agents: features.agents });
  const prefetch = useSearchPrefetch();
  const context = useSearchRowContext({
    open,
    recordSearch,
    onShowAllPeople: resultItems.showAllPeople,
    query: results.query,
    scope,
    agents: features.agents,
    onRetry: results.retry,
    prefetch,
  });
  const items = searchBodyItems({
    searching,
    failed: results.isError,
    hitCount: results.hits?.length,
    recents,
    results: resultItems.items,
  });

  useEffect(() => {
    if (shownQuery.current === results.query) return;
    shownQuery.current = results.query;
    restingScroll.scrollToTop({ animated: false });
  }, [results.query, restingScroll]);

  return (
    <>
      <Stack.Screen
        options={{
          headerLargeTitle: true,
          title: m.common_actions_search(),
        }}
      />
      <SearchToolbar onChangeText={setSearchText} onCancel={() => setSearchText("")} />
      <LegendList
        refScrollView={restingScroll.scrollRef}
        testID="searchScreen"
        data={items}
        extraData={context}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        scrollToOverflowEnabled
        scrollEventThrottle={16}
        onScroll={restingScroll.onScroll}
        onScrollBeginDrag={restingScroll.onScrollBeginDrag}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={LIST_PADDING}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        renderItem={({ item }) => <SearchListRow item={item} context={context} />}
        recycleItems
        estimatedItemSize={SEARCH_ROW_ESTIMATE}
        onViewableItemsChanged={prefetch.visible.onViewableItemsChanged}
        viewabilityConfig={prefetch.visible.viewabilityConfig}
        ListHeaderComponent={
          <>
            <ScopeChips options={options} selected={scope} onSelect={setSelectedScope} />
            <SearchAnswerCard
              answer={answer}
              failed={failed}
              expected={answerExpected}
              query={question}
              onRetry={retry}
            />
            {showAsk && askFirst ? <SearchAsk query={trimmed} /> : null}
          </>
        }
        ListFooterComponent={showAsk && !askFirst ? <SearchAsk query={trimmed} /> : null}
      />
    </>
  );
}
