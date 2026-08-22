import type {
  Mentionable,
  MentionNodeAttrs,
  MentionSuggestionItem,
} from "@reintersect/tiptap/isomorphic";
import type { MentionDefaultItems, MentionSearchFn } from "./searchContext";
import { untrack } from "svelte";

const SEARCH_DEBOUNCE_MS = 100;

export interface HighlightedCharacter {
  character: string;
  matched: boolean;
}

export const highlightSubsequence = (text: string, query: string): HighlightedCharacter[] => {
  const characters = [...text];
  const mask = characters.map(() => false);
  const needle = [...query.trim().toLocaleLowerCase()];
  const haystack = [...text.toLocaleLowerCase()];
  let searchFrom = 0;

  for (const character of needle) {
    const matchOffset = haystack.slice(searchFrom).indexOf(character);
    const matchIndex = matchOffset < 0 ? -1 : searchFrom + matchOffset;
    if (matchIndex < 0) {
      return characters.map((unmatchedCharacter) => ({
        character: unmatchedCharacter,
        matched: false,
      }));
    }
    mask[matchIndex] = true;
    searchFrom = matchIndex + 1;
  }

  return characters.map((character, index) => ({ character, matched: mask[index] }));
};

export class MentionSuggestionState {
  items = $state<MentionSuggestionItem[]>([]);
  loading = $state(false);
  failed = $state(false);
  activeIndex = $state(0);
  typeFilter = $state<Mentionable | null>(null);
  listElement = $state<HTMLElement | null>(null);

  selectedValue = $derived(
    this.items[this.activeIndex]
      ? `${this.items[this.activeIndex].type}:${this.items[this.activeIndex].id}`
      : "",
  );

  moveBy(offset: number) {
    if (this.items.length === 0) {
      return;
    }
    this.activeIndex = (this.activeIndex + offset + this.items.length) % this.items.length;
    queueMicrotask(() => {
      this.listElement
        ?.querySelector<HTMLElement>('[aria-selected="true"], [data-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    });
  }

  cycleType(types: (Mentionable | null)[]) {
    const index = types.indexOf(this.typeFilter);
    this.typeFilter = types[(index + 1) % types.length];
  }

  setActiveItem(item: MentionSuggestionItem) {
    const index = this.items.indexOf(item);
    if (index >= 0) {
      this.activeIndex = index;
    }
  }

  resetResults(items: MentionSuggestionItem[]) {
    const active = untrack(() => this.items[this.activeIndex]);
    const preserved = active
      ? items.findIndex((item) => item.type === active.type && item.id === active.id)
      : -1;

    this.items = items;
    this.activeIndex = preserved < 0 ? 0 : preserved;
    this.loading = false;
  }

  clear() {
    this.items = [];
    this.loading = false;
  }

  runSearch(
    query: string,
    search: MentionSearchFn | undefined,
    getDefaultItems?: () => MentionDefaultItems,
  ) {
    const normalizedQuery = query.trim();
    const types = this.typeFilter ? [this.typeFilter] : undefined;
    if (!search) {
      this.clear();
      return;
    }

    if (normalizedQuery.length < 1) {
      this.failed = false;
      if (!getDefaultItems) {
        this.clear();
        return;
      }

      const defaults = getDefaultItems();
      if (defaults.loading) {
        this.items = [];
        this.loading = true;
        return;
      }

      this.resetResults(defaults.items.filter((item) => !types || types.includes(item.type)));
      return;
    }

    this.items = [];
    this.loading = true;
    this.failed = false;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      search(normalizedQuery, { types, signal: controller.signal })
        .then((results) => {
          if (!controller.signal.aborted) this.resetResults(results);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          this.items = [];
          this.failed = true;
          this.loading = false;
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }

  handleKeyDown(
    event: KeyboardEvent,
    types: (Mentionable | null)[],
    select: (attrs: MentionNodeAttrs) => void,
  ) {
    if (event.key === "ArrowDown") this.moveBy(1);
    else if (event.key === "ArrowUp") this.moveBy(-1);
    else if (event.key === "Tab") this.cycleType(types);
    else if (event.key === "Enter") {
      const item = this.items[this.activeIndex];
      if (item) {
        select({
          id: item.id,
          text: item.text,
          itemType: item.type,
          emoji: item.emoji,
          contextLabel: item.contextLabel,
        });
      }
    } else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }
}
