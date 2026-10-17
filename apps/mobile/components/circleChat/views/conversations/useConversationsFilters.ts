import type { SearchBarCommands } from "react-native-screens";
import type { ConversationsFilters, ConversationsRouteParams } from "./conversationsFilters";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { conversationsFiltersFrom, conversationsRouteParams } from "./conversationsFilters";

const SEARCH_DEBOUNCE_MS = 250;

export const useConversationsFilters = () => {
  const router = useRouter();
  const params = useLocalSearchParams<ConversationsRouteParams>();
  const searchRef = useRef<SearchBarCommands>(null);
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const filters: ConversationsFilters = { ...conversationsFiltersFrom(params), query: debounced };

  const setFilters = (next: ConversationsFilters) => {
    router.setParams(conversationsRouteParams(next));
    if (next.query !== "" || query === "") return;

    setQuery("");
    searchRef.current?.clearText();
  };

  return { filters, setFilters, setQuery, searchRef };
};
