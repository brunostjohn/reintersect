import type { ChatRosterListState, ChatRosterPeer } from "./types.ts";
import { CONNECT_ROSTER_LIMIT_MAX, queries } from "@reintersect/zero";
import { Debounced } from "runed";
import { useZeroQuery } from "$lib/components/zero";
import { ROSTER_PAGE_SIZE, ROSTER_SKELETON_ROWS } from "./rosterPeers.ts";

const SEARCH_DEBOUNCE_MS = 200;

interface ChatRosterListOptions {
  readonly teamId: string;
  readonly peer: ChatRosterPeer;
}

class ChatRosterListController {
  #searchValue = $state("");
  #paging = $state({ search: "", limit: ROSTER_PAGE_SIZE });

  #debounced;
  #search;
  #limit;
  #query;
  #rows;
  #settled;
  #canLoadMore;
  #total;
  #state;

  constructor(options: () => ChatRosterListOptions) {
    this.#debounced = new Debounced(() => this.#searchValue, SEARCH_DEBOUNCE_MS);
    this.#search = $derived(this.#debounced.current.trim());
    this.#limit = $derived(
      this.#paging.search === this.#search ? this.#paging.limit : ROSTER_PAGE_SIZE,
    );
    this.#query = useZeroQuery(() => {
      const { teamId, peer } = options();

      return queries.connect.roster({
        teamId,
        peerId: peer.id,
        search: this.#search || undefined,
        limit: this.#limit,
      });
    });
    this.#rows = $derived(this.#query.current ?? []);
    this.#settled = $derived(this.#query.complete && !this.#query.stale);
    this.#canLoadMore = $derived(
      this.#settled && this.#rows.length >= this.#limit && this.#limit < CONNECT_ROSTER_LIMIT_MAX,
    );
    this.#total = $derived.by(() => {
      if (this.#search.length === 0) {
        return Math.max(options().peer.rosterCount, this.#rows.length);
      }
      if (this.#settled && this.#rows.length < this.#limit) return this.#rows.length;

      return undefined;
    });
    this.#state = $derived.by((): ChatRosterListState => {
      if (this.#rows.length > 0) return { kind: "rows" };
      if (this.#query.error !== undefined) return { kind: "error" };
      if (this.#settled && this.#search.length > 0) {
        return { kind: "noMatch", search: this.#search };
      }
      if (this.#settled) return { kind: "empty" };

      const expected = options().peer.rosterCount;

      if (this.#search.length > 0 || expected === 0) return { kind: "pending" };

      return { kind: "loading", rows: Math.min(expected, ROSTER_SKELETON_ROWS) };
    });
  }

  get searchValue() {
    return this.#searchValue;
  }

  set searchValue(value: string) {
    this.#searchValue = value;
  }

  get filtering() {
    return this.#searchValue.trim().length > 0;
  }

  get rows() {
    return this.#rows;
  }

  get total() {
    return this.#total;
  }

  get state() {
    return this.#state;
  }

  get failed() {
    return this.#query.error !== undefined;
  }

  readonly loadMore = () => {
    if (!this.#canLoadMore) return;

    this.#paging = {
      search: this.#search,
      limit: Math.min(this.#limit + ROSTER_PAGE_SIZE, CONNECT_ROSTER_LIMIT_MAX),
    };
  };

  readonly retry = () => {
    this.#query.refetch();
  };
}

export const useChatRosterList = (options: () => ChatRosterListOptions) =>
  new ChatRosterListController(options);
