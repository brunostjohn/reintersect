import type { SearchSettled } from "@reintersect/backend/schema";
import type { Editor } from "@tiptap/core";
import type { DraftQuery } from "./draftQuery";
import { Debounced, resource, watch } from "runed";
import { askSearch } from "$lib/effect/askSearch";
import {
  BEFORE_POST_IDLE_MS,
  BEFORE_POST_TITLE_OVERLAP,
  canonicalDraftQuery,
  canonicalDraftTitle,
  shouldRefetchDraftQuery,
  tokenOverlap,
} from "./draftQuery";

export type BeforePostState = "hidden" | "populated";

interface DraftAnswer extends DraftQuery {
  readonly settled: SearchSettled | null;
}

interface BeforePostOptions {
  readonly enabled: () => boolean;
  readonly title: () => string;
  readonly content: () => string;
  readonly titleFocused: () => boolean;
}

export const draftText = ({ state }: Editor) =>
  state.doc.textBetween(0, state.doc.content.size, " ");

class BeforePostStore {
  readonly #cache = new Map<string, DraftAnswer>();
  #dismissed = $state(false);
  #committed = $state<DraftQuery | null>(null);
  #visible;
  #titleText;
  #query;
  #idleQuery;
  #search;
  #answer;
  #state;

  constructor(options: BeforePostOptions) {
    this.#visible = $derived(options.enabled() && !this.#dismissed);
    this.#titleText = $derived(canonicalDraftTitle(options.title()));
    this.#query = $derived.by(() =>
      this.#visible
        ? canonicalDraftQuery({ title: options.title(), content: options.content() })
        : null,
    );
    this.#idleQuery = new Debounced(() => this.#query, BEFORE_POST_IDLE_MS);
    this.#search = resource(
      () => this.#committed,
      async (committed, _previous, { data, signal }) => {
        if (committed === null) return data ?? null;

        const settled = await askSearch(
          (client) => client.Search.searchSettled({ payload: { query: committed.query } }),
          signal,
        );

        const answer = { ...committed, settled: settled ?? null };
        this.#cache.set(answer.query, answer);
        if (answer.settled) return answer;

        return data?.settled ? data : answer;
      },
      { lazy: true },
    );
    this.#answer = $derived.by(() => {
      if (!this.#visible) return null;

      const query = this.#query;
      const cached = query === null ? undefined : this.#cache.get(query);
      if (cached?.settled) return cached;

      const current = this.#search.current ?? null;
      if (current?.settled) {
        return tokenOverlap(current.title, this.#titleText) >= BEFORE_POST_TITLE_OVERLAP
          ? current
          : null;
      }

      return cached ?? current;
    });
    this.#state = $derived<BeforePostState>(this.#answer?.settled ? "populated" : "hidden");

    watch(
      () => this.#idleQuery.current,
      (query) => {
        if (query === null || !shouldRefetchDraftQuery(this.#committed?.query ?? null, query))
          return;

        this.#fetch(query);
      },
    );
    watch(
      () => options.titleFocused(),
      (focused, wasFocused) => {
        if (focused || !wasFocused || !this.#idleQuery.pending) return;

        this.#idleQuery.cancel();
        const query = this.#query;
        if (query !== null) this.#fetch(query);
      },
      { lazy: true },
    );
  }

  #fetch(query: string) {
    if (this.#cache.has(query) || this.#committed?.query === query) return;

    this.#committed = { query, title: this.#titleText };
  }

  get query() {
    return this.#answer?.query ?? "";
  }

  get settled() {
    return this.#answer?.settled ?? null;
  }

  get state() {
    return this.#state;
  }

  dismiss() {
    this.#dismissed = true;
  }
}

export const useBeforePost = (options: BeforePostOptions) => new BeforePostStore(options);
