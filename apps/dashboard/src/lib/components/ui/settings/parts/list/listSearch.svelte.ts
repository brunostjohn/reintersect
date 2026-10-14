import { SEARCH_TERM_MAX_LENGTH } from "@reintersect/zero/helpers";
import { parseAsString, useQueryState } from "nuqs-svelte";
import { useDebounce, watch } from "runed";
import { untrack } from "svelte";

const SEARCH_DEBOUNCE_MS = 250;

class SettingsListSearch {
  readonly #store = useQueryState("q", parseAsString);

  value = $state(untrack(() => this.#store.current ?? ""));

  readonly #commit = useDebounce(() => {
    const next = this.value.trim();

    if (next === this.term) return;

    this.#store.current = next.length > 0 ? next : null;
  }, SEARCH_DEBOUNCE_MS);

  constructor() {
    watch(
      () => this.value,
      () => void this.#commit(),
      { lazy: true },
    );

    watch(
      () => this.#store.current,
      (next) => {
        if ((next ?? "").trim() !== this.value.trim()) this.value = next ?? "";
      },
      { lazy: true },
    );
  }

  get term() {
    return (this.#store.current ?? "").trim().slice(0, SEARCH_TERM_MAX_LENGTH);
  }

  get active() {
    return this.term.length > 0;
  }

  clear = () => {
    this.value = "";
    this.#store.current = null;
  };
}

export const useSettingsListSearch = () => new SettingsListSearch();

export type { SettingsListSearch };
