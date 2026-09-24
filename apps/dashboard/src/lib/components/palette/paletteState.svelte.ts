import type { SearchPaletteEntrypoint } from "$lib/analytics";
import type { SearchCategory } from "$lib/search/types";
import { analytics } from "$lib/analytics";
import { loadQuestionGate } from "$lib/search/questionGate.svelte";
import { searchFilterOf } from "$lib/search/state.svelte";

interface OpenPaletteOptions {
  entrypoint: SearchPaletteEntrypoint;
  category?: SearchCategory;
}

const createPaletteState = () => {
  let open = $state(false);
  let everOpened = $state(false);
  let category = $state<SearchCategory>("everything");
  let query = $state("");

  const openFrom = ({
    entrypoint,
    category: initialCategory = "everything",
  }: OpenPaletteOptions) => {
    if (open) return;

    query = "";
    category = initialCategory;
    analytics.capture("search_palette_opened", {
      entrypoint,
      palette_category: searchFilterOf(initialCategory),
    });
    open = true;
    everOpened = true;
    void loadQuestionGate();
  };

  return {
    set open(value: boolean) {
      open = value;
      everOpened ||= value;

      if (value) void loadQuestionGate();
    },
    get open() {
      return open;
    },
    get everOpened() {
      return everOpened;
    },
    set query(value: string) {
      query = value;
    },
    get query() {
      return query;
    },
    get category() {
      return category;
    },
    openFrom,
    close() {
      open = false;
    },
    setCategory(next: SearchCategory) {
      category = next;
    },
  };
};

export const paletteState = createPaletteState();
