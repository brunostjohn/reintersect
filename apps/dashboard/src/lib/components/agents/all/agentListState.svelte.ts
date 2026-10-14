import type { AgentConversationFilter } from "@reintersect/zero";
import type { GetPageQuery, GetSingleQuery } from "$lib/components/zero";
import type { AgentConversationRow, AgentStartRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { getAgentConversationsPageQuery, queries } from "@reintersect/zero";
import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";
import { resource } from "runed";
import { analytics } from "$lib/analytics";
import { searchAgentConversationIds } from "$lib/components/agents/search";
import { useAuthContext } from "$lib/components/authGuard/context";
import { localRuntime } from "$lib/constants";
import { useMemoryExtrasFeature } from "$lib/hooks";
import { useAgentNoun } from "$lib/preferences";

export const AGENT_CONVERSATION_FILTERS = [
  "running",
  "failed",
  "sharedWithMe",
  "sharedByMe",
  "archived",
] as const satisfies ReadonlyArray<AgentConversationFilter>;

class AgentListState {
  readonly #auth = useAuthContext();
  readonly #agentNoun = useAgentNoun();
  readonly #extras = useMemoryExtrasFeature();
  readonly #filterStore = useQueryState(
    "filter",
    parseAsStringLiteral<AgentConversationFilter>(AGENT_CONVERSATION_FILTERS),
  );
  readonly #trackedSearches = new Set<string>();

  #retryEpoch = $state(0);
  #searchEpoch = $state(0);
  search = $state("");

  readonly #searchTerm = $derived(this.#extras.current ? this.search.trim() : "");
  readonly #searchResults = resource(
    [
      () => this.#searchTerm,
      () => this.#auth.meilisearchToken,
      () => this.#auth.userId,
      () => this.#searchEpoch,
    ],
    async ([term, token, userId], _previous, { signal }) => {
      if (term.length === 0) return { ids: [], term };
      if (!(token && userId)) return undefined;

      return { ids: await searchAgentConversationIds(term, { signal, token, userId }), term };
    },
    { debounce: 200, lazy: true },
  );
  readonly #settledSearch = $derived(
    this.#searchResults.current?.term === this.#searchTerm
      ? this.#searchResults.current
      : undefined,
  );

  constructor() {
    $effect(() => {
      const settled = this.#settledSearch;

      if (!settled || settled.term.length < 2) return;
      if (this.#trackedSearches.has(settled.term)) return;

      this.#trackedSearches.add(settled.term);
      analytics.capture("search_performed", {
        filter: "agent_conversations",
        query_length: settled.term.length,
        result_count: settled.ids.length,
        search_mode: localRuntime ? "keyword" : "hybrid",
        search_surface: "agent_conversations",
      });
    });
  }

  get filter() {
    return this.#filterStore.current ?? null;
  }

  set filter(value: AgentConversationFilter | null) {
    this.#filterStore.current = value;
  }

  get searchEnabled() {
    return this.#extras.current;
  }

  get searchTerm() {
    return this.#searchTerm;
  }

  get searchIds() {
    return this.#settledSearch?.ids ?? [];
  }

  get searchFailed() {
    return this.#searchTerm.length > 0 && this.#searchResults.error !== undefined;
  }

  get searching() {
    return this.#searchTerm.length > 0 && this.#settledSearch === undefined && !this.searchFailed;
  }

  get searchPlaceholder() {
    return m.agents_list_search_placeholder({ nounPlural: this.#agentNoun.lowerPlural });
  }

  get historyKey() {
    return `agent-conversations-${this.#auth.memberId}-${this.filter ?? "all"}`;
  }

  get listContextParams() {
    return { memberId: this.#auth.memberId, retryEpoch: this.#retryEpoch, filter: this.filter };
  }

  get filteredEmptyCopy() {
    const { filter } = this;

    if (filter === null) return undefined;

    const copy = {
      running: {
        title: m.agents_list_empty_running_title(),
        body: m.agents_list_empty_running_body({ nounTitlePlural: this.#agentNoun.titlePlural }),
      },
      failed: {
        title: m.agents_list_empty_failed_title(),
        body: m.agents_list_empty_failed_body(),
      },
      sharedWithMe: {
        title: m.agents_list_empty_shared_with_me_title(),
        body: m.agents_list_empty_shared_with_me_body(),
      },
      sharedByMe: {
        title: m.agents_list_empty_shared_by_me_title(),
        body: m.agents_list_empty_shared_by_me_body(),
      },
      archived: {
        title: m.agents_list_empty_archived_title(),
        body: m.agents_list_empty_archived_body(),
      },
    };

    return copy[filter];
  }

  getPageQuery: GetPageQuery<AgentConversationRow, AgentStartRow> = ({ limit, start, dir }) => ({
    query: getAgentConversationsPageQuery({
      limit,
      start,
      dir,
      filter: this.filter ?? undefined,
    }),
    options: { ttl: "5m" },
  });

  getSingleQuery: GetSingleQuery<AgentConversationRow> = ({ id }) => ({
    query: queries.ai.listedConversation({ id, filter: this.filter ?? undefined }),
    options: { ttl: "5m" },
  });

  toStartRow = ({ id, lastMessageAt }: AgentConversationRow): AgentStartRow => ({
    id,
    lastMessageAt,
  });

  getRowKey = ({ id }: AgentConversationRow) => id;

  retryList = () => {
    this.#retryEpoch += 1;
  };

  retrySearch = () => {
    this.#searchEpoch += 1;
  };

  clearFilter = () => {
    this.filter = null;
  };
}

export const useAgentListState = () => new AgentListState();
