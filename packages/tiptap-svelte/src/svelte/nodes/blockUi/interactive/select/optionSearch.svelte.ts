import type { OptionSearchState, SearchOutcome } from "@reintersect/tiptap/isomorphic/blockUiView";
import {
  SEARCH_DEBOUNCE_MS,
  SEARCH_MAX_RESULTS,
  SEARCH_MIN_LENGTH,
} from "@reintersect/tiptap/isomorphic/blockUiView";

const IDLE: OptionSearchState = { status: "idle" };

export class OptionSearch {
  readonly #search: (query: string) => Promise<SearchOutcome>;
  #state = $state<OptionSearchState>(IDLE);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #latest = 0;

  constructor(search: (query: string) => Promise<SearchOutcome>) {
    this.#search = search;
  }

  get state() {
    return this.#state;
  }

  update(query: string) {
    const trimmed = query.trim();

    if (trimmed.length < SEARCH_MIN_LENGTH) {
      this.#cancel();
      this.#state = IDLE;
      return;
    }

    this.#schedule(trimmed, SEARCH_DEBOUNCE_MS);
  }

  retry() {
    if (this.#state.status === "failed") this.#schedule(this.#state.query, 0);
  }

  dispose() {
    this.#cancel();
  }

  #cancel() {
    clearTimeout(this.#timer);
    this.#latest += 1;
  }

  #schedule(query: string, delay: number) {
    this.#cancel();

    const token = this.#latest;

    this.#state = {
      status: "searching",
      query,
      options: this.#state.status === "idle" ? [] : this.#state.options,
    };
    this.#timer = setTimeout(() => {
      void this.#search(query).then((outcome) => {
        if (token !== this.#latest) return;

        this.#state =
          outcome.status === "completed"
            ? {
                status: "completed",
                query,
                options: outcome.options.slice(0, SEARCH_MAX_RESULTS),
              }
            : { status: "failed", query, options: [] };
      });
    }, delay);
  }
}
