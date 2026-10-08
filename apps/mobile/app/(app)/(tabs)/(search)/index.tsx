import type { OpenHandlers, RecordSearchSelection } from "@/components/search/types";
import type { SearchGates, SearchScope } from "@/lib/meilisearch/types";
import { m } from "@reintersect/copy/messages";
import { looksLikeQuestion } from "@reintersect/effect/clientUtils";
import { Stack } from "expo-router";
import { CircleAlert } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { ScrollView } from "react-native";
import { EmptyState } from "@/components/EmptyState";
import { RecentSearches } from "@/components/search/RecentSearches";
import { ScopeChips } from "@/components/search/ScopeChips";
import { SearchAnswerCard } from "@/components/search/SearchAnswerCard";
import { SearchAsk } from "@/components/search/SearchAsk";
import { SearchNoMatches } from "@/components/search/SearchNoMatches";
import { SearchResults } from "@/components/search/SearchResults";
import {
  useSearchAnswer,
  useSearchFeatures,
  useSearchResults,
} from "@/components/search/useSearch";
import { useSearchNavigation } from "@/components/search/useSearchNavigation";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useRestingScrollTop } from "@/hooks/useRestingScrollTop";
import { SEARCH_SCOPES } from "@/lib/meilisearch/types";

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

interface SearchBodyProps {
  searching: boolean;
  scope: SearchScope;
  agents: boolean;
  results: ReturnType<typeof useSearchResults>;
  open: OpenHandlers;
  recordSearch: (selection: RecordSearchSelection) => void;
}

const SearchBody = ({ searching, scope, agents, results, open, recordSearch }: SearchBodyProps) => {
  if (!searching) return <RecentSearches open={open} agents={agents} />;
  if (results.isError) {
    return (
      <EmptyState
        icon={CircleAlert}
        message={m.mobile_home_search_search_couldn_t_search_check()}
        action={{ label: m.common_actions_retry(), onPress: results.retry }}
      />
    );
  }
  if (results.hits === undefined) return null;
  if (results.hits.length === 0) {
    return <SearchNoMatches query={results.query} scope={scope} agents={agents} />;
  }
  return <SearchResults sections={results.sections} open={open} recordSearch={recordSearch} />;
};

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
  const noMatches = searching && !results.isError && results.hits?.length === 0;
  const askFirst = looksLikeQuestion(trimmed) || noMatches;
  const restingScroll = useRestingScrollTop();
  const scrollRef = useRef<ScrollView>(null);
  const shownQuery = useRef(results.query);

  useEffect(() => {
    if (shownQuery.current === results.query) return;
    shownQuery.current = results.query;
    restingScroll.scrollToTop((y) => scrollRef.current?.scrollTo({ animated: false, y }));
  }, [results.query, restingScroll]);

  return (
    <>
      <Stack.Screen
        options={{
          headerLargeTitle: true,
          title: m.common_actions_search(),
        }}
      />
      <Stack.SearchBar
        hideNavigationBar={false}
        placement="automatic"
        hideWhenScrolling={false}
        placeholder={m.common_actions_search()}
        autoCapitalize="none"
        onChangeText={(event) => setSearchText(event.nativeEvent.text)}
        onCancelButtonPress={() => setSearchText("")}
      />
      <ScrollView
        ref={scrollRef}
        testID="searchScreen"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        scrollToOverflowEnabled
        scrollEventThrottle={16}
        onScroll={restingScroll.onScroll}
        onScrollBeginDrag={restingScroll.onScrollBeginDrag}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="pb-8"
      >
        <ScopeChips options={options} selected={scope} onSelect={setSelectedScope} />
        <SearchAnswerCard answer={answer} failed={failed} query={question} onRetry={retry} />
        {showAsk && askFirst ? <SearchAsk query={trimmed} /> : null}
        <SearchBody
          searching={searching}
          scope={scope}
          agents={features.agents}
          results={results}
          open={open}
          recordSearch={recordSearch}
        />
        {showAsk && !askFirst ? <SearchAsk query={trimmed} /> : null}
      </ScrollView>
    </>
  );
}
