import { Debounced, resource } from "runed";
import { HYBRID_DEBOUNCE_MS } from "$lib/search/meiliQueries";
import { looksLikeQuestion } from "$lib/search/questionGate.svelte";
import { askSearchAnswer } from "./answerStream";

export type SearchAnswerState = "answering" | "error" | "hidden" | "loading" | "populated";

interface SearchAnswerOptions {
  readonly enabled: () => boolean;
  readonly query: () => string;
}

class AnswerStore {
  #askQuery;
  #settledQuery;
  #sourcesFor = $state<string | null>(null);
  #search;
  #answer;
  #state;

  constructor(options: SearchAnswerOptions) {
    this.#askQuery = $derived.by(() => {
      const query = options.query().trim();

      return options.enabled() && looksLikeQuestion(query) ? query : null;
    });
    this.#settledQuery = new Debounced(() => this.#askQuery, HYBRID_DEBOUNCE_MS);
    this.#search = resource(
      () => (this.#settledQuery.current === this.#askQuery ? this.#askQuery : null),
      async (askQuery, _previous, { signal }) => {
        this.#sourcesFor = null;

        if (askQuery === null) return null;

        const answer = await askSearchAnswer({
          query: askQuery,
          signal,
          onSources: () => {
            this.#sourcesFor = askQuery;
          },
        });

        return { answer, query: askQuery };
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
      if (this.#search.loading) {
        return this.#sourcesFor === this.#askQuery ? "answering" : "loading";
      }

      return this.#search.error && this.#settledQuery.current === this.#askQuery
        ? "error"
        : "hidden";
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
