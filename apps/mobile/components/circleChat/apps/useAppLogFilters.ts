import type { SearchBarCommands } from "react-native-screens";
import type { AppLogFilters, AppLogRouteParams } from "./appLogFilters";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { appLogFiltersFrom, appLogQueryArgs, toggleAppLogStream } from "./appLogFilters";

const SEARCH_DEBOUNCE_MS = 250;

interface ChosenStreams {
  readonly linked: string;
  readonly streams: ReadonlyArray<string>;
}

export const useAppLogFilters = (streamIds: ReadonlyArray<string>) => {
  const params = useLocalSearchParams<AppLogRouteParams>();
  const searchRef = useRef<SearchBarCommands>(null);
  const fromLink = appLogFiltersFrom(params).streams;
  const linked = fromLink.join(",");
  const [chosen, setChosen] = useState<ChosenStreams>({ linked, streams: fromLink });
  const [query, setQuery] = useState("");
  const settledQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const streams = chosen.linked === linked ? chosen.streams : fromLink;
  const filters: AppLogFilters = { streams, query: query === "" ? "" : settledQuery };

  const setStreams = (next: ReadonlyArray<string>) => setChosen({ linked, streams: next });

  return {
    filters,
    args: appLogQueryArgs({ filters, streamIds }),
    searchRef,
    setQuery,
    toggleStream: (streamId: string) => setStreams(toggleAppLogStream(filters, streamId).streams),
    clearStreams: () => setStreams([]),
    clear: () => {
      searchRef.current?.clearText();
      setQuery("");
      setStreams([]);
    },
  };
};
