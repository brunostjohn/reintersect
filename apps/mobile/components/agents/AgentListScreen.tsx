import type { AgentConversationFilter } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { Stack } from "expo-router";
import { useFeatureFlagResult } from "posthog-react-native";
import { useState } from "react";
import { AgentFeatureGate } from "@/components/agents/AgentFeatureGate";
import { AgentListToolbar } from "@/components/agents/AgentListToolbar";
import { AgentSearchResults } from "@/components/agents/AgentSearchResults";
import { AgentConversationList } from "@/components/agents/list/AgentConversationList";
import { RowUpgradesProvider } from "@/components/lists/rowUpgrades";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";

const SEARCH_DEBOUNCE_MS = 200;

const useAgentSearchEnabled = () => {
  const memoryExtras = useFeatureFlagResult("memoryExtras", posthog);

  return dev || (memoryExtras?.variant ?? memoryExtras?.enabled) === true;
};

const AgentListBody = () => {
  const noun = useAgentNoun();
  const searchEnabled = useAgentSearchEnabled();
  const [filter, setFilter] = useState<AgentConversationFilter | null>(null);
  const [search, setSearch] = useState("");
  const typed = searchEnabled ? search.trim() : "";
  const debounced = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const term = typed.length === 0 ? "" : debounced;

  return (
    <>
      <AgentListToolbar filter={filter} onFilterChange={setFilter} />
      {searchEnabled ? (
        <Stack.SearchBar
          placeholder={m.agents_list_search_placeholder({ nounPlural: noun.lowerPlural })}
          autoCapitalize="none"
          hideWhenScrolling
          onChangeText={(event) => setSearch(event.nativeEvent.text)}
          onCancelButtonPress={() => setSearch("")}
        />
      ) : null}
      {term.length > 0 ? <AgentSearchResults term={term} /> : null}
      {term.length === 0 ? (
        <RowUpgradesProvider ready>
          <AgentConversationList
            key={filter ?? "all"}
            filter={filter}
            onClearFilter={() => setFilter(null)}
          />
        </RowUpgradesProvider>
      ) : null}
    </>
  );
};

export const AgentListScreen = () => (
  <AgentFeatureGate>
    <AgentListBody />
  </AgentFeatureGate>
);
