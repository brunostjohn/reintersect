import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useMeilisearchToken } from "@/hooks/useMeilisearchToken";
import { captureMobileEvent } from "@/lib/analytics";
import { dev } from "@/lib/constants";
import { searchAgentConversationIds } from "./searchAgentConversations";

const SEARCH_TRACK_MIN_LENGTH = 2;

const NO_IDS: ReadonlyArray<string> = [];

export const useAgentConversationSearch = (term: string) => {
  const token = useMeilisearchToken();
  const tracked = useRef(new Set<string>());
  const search = useQuery({
    enabled: token.token !== undefined && term.length > 0,
    placeholderData: keepPreviousData,
    queryKey: ["agentConversationSearch", token.activeMemberId, term],
    queryFn: ({ signal }) => {
      if (token.token === undefined) throw new Error("Missing search token");

      return searchAgentConversationIds({ term, token: token.token, signal });
    },
  });
  const ids = search.data ?? NO_IDS;
  const settled = search.isSuccess && !search.isPlaceholderData;

  useEffect(() => {
    if (!settled || term.length < SEARCH_TRACK_MIN_LENGTH || tracked.current.has(term)) return;

    tracked.current.add(term);
    captureMobileEvent("search_performed", {
      filter: "agent_conversations",
      query_length: term.length,
      result_count: ids.length,
      search_mode: dev ? "keyword" : "hybrid",
      search_surface: "agent_conversations",
    });
  }, [settled, term, ids.length]);

  const retry = () => {
    if (token.isError) void token.refetch();
    else void search.refetch();
  };

  return {
    ids,
    settled,
    failed: search.isError || token.isError,
    retry,
  };
};
