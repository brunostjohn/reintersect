import { Debounced, resource } from "runed";
import { askSearch } from "$lib/effect/askSearch";
import { looksLikeQuestion } from "$lib/search/questionGate.svelte";
import { SEARCH_DWELL_MS } from "$lib/search/state.svelte";

export type SearchAnswerState = "error" | "hidden" | "loading" | "populated";

interface SearchAnswerOptions {
  readonly enabled: () => boolean;
  readonly query: () => string;
}

class AnswerStore {
  #askQuery;
  #idleQuery;
  #search;
  #answer;
  #state;

  constructor(options: SearchAnswerOptions) {
    this.#askQuery = $derived.by(() => {
      const query = options.query().trim();

      return options.enabled() && looksLikeQuestion(query) ? query : null;
    });
    this.#idleQuery = new Debounced(() => this.#askQuery, SEARCH_DWELL_MS);
    this.#search = resource(
      () => this.#idleQuery.current,
      async (askQuery, _previous, { signal }) => {
        if (askQuery === null) return null;

        const answer = await askSearch(
          (client) => client.Search.searchAnswer({ payload: { query: askQuery } }),
          signal,
        );

        return { answer: answer ?? null, query: askQuery };
      },
      { lazy: true },
    );
    this.#answer = $derived.by(() => {
      const result = this.#search.current;

      return result && result.query === this.#askQuery ? result.answer : null;
    });
    this.#state = $derived.by<SearchAnswerState>(() => {
      if (this.#askQuery === null) return "hidden";
      if (this.#answer) return "populated";
      if (this.#search.loading) return "loading";

      return this.#search.error && this.#idleQuery.current === this.#askQuery ? "error" : "hidden";
    });
  }

  get answer() {
    return this.#answer;
  }

  get state() {
    return this.#state;
  }

  retry = () => {
    void this.#search.refetch();
  };
}

export const useSearchAnswer = (options: SearchAnswerOptions) => new AnswerStore(options);

export type SearchAnswerStore = ReturnType<typeof useSearchAnswer>;
