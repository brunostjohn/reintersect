import type {
  Mentionable,
  MentionNodeAttrs,
  MentionSuggestionItem,
} from "@reintersect/tiptap/isomorphic";
import type { MentionPinnedItems } from "./pinnedItems";
import type { MentionDefaultItems, MentionInstantFn, MentionSearchFn } from "./searchContext";
import { Array } from "effect";
import { untrack } from "svelte";
import { matchPinnedItems } from "./pinnedItems";

const SEARCH_DEBOUNCE_MS = 100;

const HELD_KEYS = new Set(["ArrowDown", "ArrowUp", "Tab", "Enter"]);

export const MENTION_DEFAULT_PEOPLE_LIMIT = 8;

export const MENTION_DEFAULT_CIRCLES_LIMIT = 4;

export interface HighlightedRun {
  readonly text: string;
  readonly matched: boolean;
}

interface SubsequenceMatch {
  readonly from: number;
  readonly indexes: ReadonlySet<number>;
}

const subsequenceIndexes = (haystack: readonly string[], needle: readonly string[]) =>
  needle.reduce<SubsequenceMatch | null>(
    (match, character) => {
      if (match === null) return null;

      const index = haystack.indexOf(character, match.from);

      return index < 0 ? null : { from: index + 1, indexes: new Set([...match.indexes, index]) };
    },
    { from: 0, indexes: new Set<number>() },
  );

export const highlightSubsequence = (text: string, query: string): HighlightedRun[] => {
  const characters = [...text];
  const match = subsequenceIndexes(
    characters.map((character) => character.toLocaleLowerCase()),
    [...query.trim().toLocaleLowerCase()],
  );
  const flagged = characters.map((character, index) => ({
    character,
    matched: match?.indexes.has(index) ?? false,
  }));

  if (!Array.isNonEmptyReadonlyArray(flagged)) return [];

  return Array.groupWith(flagged, (a, b) => a.matched === b.matched).map((run) => ({
    text: run.map(({ character }) => character).join(""),
    matched: run[0].matched,
  }));
};

const withinDefaultLimits = (items: readonly MentionSuggestionItem[]) => [
  ...items.filter(({ type }) => type === "person").slice(0, MENTION_DEFAULT_PEOPLE_LIMIT),
  ...items.filter(({ type }) => type === "circle").slice(0, MENTION_DEFAULT_CIRCLES_LIMIT),
  ...items.filter(({ type }) => type !== "person" && type !== "circle"),
];

const itemKey = (item: MentionSuggestionItem) => `${item.type}:${item.id}`;

const withPinned = (
  pinned: readonly MentionSuggestionItem[],
  items: readonly MentionSuggestionItem[],
) => {
  const pinnedKeys = new Set(pinned.map(itemKey));
  return [...pinned, ...items.filter((item) => !pinnedKeys.has(itemKey(item)))];
};

export interface MentionSuggestionStateOptions {
  readonly pinned?: MentionPinnedItems;
}

export class MentionSuggestionState {
  items = $state<MentionSuggestionItem[]>([]);
  loading = $state(false);
  failed = $state(false);
  activeIndex = $state(0);
  typeFilter = $state<Mentionable | null>(null);
  listElement = $state<HTMLElement | null>(null);
  heldKey = $state<string | null>(null);
  #lastSource: "defaults" | "search" = "defaults";
  #lastTypeFilter: Mentionable | null = null;
  readonly #pinned: MentionPinnedItems | undefined;

  selectedValue = $derived(
    this.items[this.activeIndex] ? itemKey(this.items[this.activeIndex]) : "",
  );

  constructor(options: MentionSuggestionStateOptions = {}) {
    this.#pinned = options.pinned;
  }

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

  cycleType(types: (Mentionable | null)[], direction: 1 | -1 = 1) {
    if (types.length === 0) return;
    const index = types.indexOf(this.typeFilter);
    // An unknown filter steps onto the first tab going forward and the last going back.
    if (index < 0) {
      this.typeFilter = direction > 0 ? types[0] : types[types.length - 1];
      return;
    }
    this.typeFilter = types[(index + direction + types.length) % types.length];
  }

  setActiveItem(item: MentionSuggestionItem) {
    if (this.heldKey !== null) return;

    const index = this.items.indexOf(item);
    if (index >= 0) {
      this.activeIndex = index;
    }
  }

  isHeld(item: MentionSuggestionItem) {
    return this.heldKey === itemKey(item);
  }

  hold(item: MentionSuggestionItem) {
    this.setActiveItem(item);
    this.heldKey = itemKey(item);
  }

  release() {
    this.heldKey = null;
  }

  #showItems(items: MentionSuggestionItem[]) {
    const active = untrack(() => this.items[this.activeIndex]);
    const preserved = active
      ? items.findIndex((item) => item.type === active.type && item.id === active.id)
      : -1;

    this.items = items;
    this.activeIndex = preserved < 0 ? 0 : preserved;
  }

  #pinnedMatches(query: string, typeFilter: Mentionable | null) {
    if (typeFilter || !this.#pinned) return [];
    return matchPinnedItems(this.#pinned.items, query);
  }

  #isPinned(item: MentionSuggestionItem) {
    return this.#pinned?.items.some((pinned) => itemKey(pinned) === itemKey(item)) ?? false;
  }

  resetResults(items: MentionSuggestionItem[]) {
    this.#showItems(items);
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
    instant?: MentionInstantFn,
  ) {
    const normalizedQuery = query.trim();
    const { typeFilter } = this;
    const typeChanged = typeFilter !== this.#lastTypeFilter;
    const types = typeFilter ? [typeFilter] : undefined;
    const pinned = this.#pinnedMatches(normalizedQuery, typeFilter);

    this.#lastTypeFilter = typeFilter;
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
      this.#lastSource = "defaults";
      if (defaults.loading) {
        this.#showItems(pinned);
        this.loading = true;
        return;
      }

      this.resetResults(
        withPinned(
          pinned,
          withinDefaultLimits(defaults.items.filter((item) => !types || types.includes(item.type))),
        ),
      );
      return;
    }

    const stale = this.#lastSource === "defaults" || typeChanged;
    const previous = stale ? [] : untrack(() => this.items).filter((item) => !this.#isPinned(item));

    this.#lastSource = "search";
    this.loading = true;
    this.failed = false;

    const instantItems = instant?.(normalizedQuery, { types }) ?? [];
    const instantKeys = new Set(instantItems.map(itemKey));
    const kept = previous.filter((item) => !instantKeys.has(itemKey(item)));

    this.#showItems(withPinned(pinned, [...instantItems, ...kept]));

    const controller = new AbortController();
    const timer = setTimeout(() => {
      search(normalizedQuery, {
        types,
        signal: controller.signal,
        onResults: (results) => {
          if (!controller.signal.aborted) this.resetResults(withPinned(pinned, results));
        },
      })
        .then((results) => {
          if (!controller.signal.aborted) this.resetResults(withPinned(pinned, results));
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          this.#showItems(pinned);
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
    if (this.heldKey !== null && HELD_KEYS.has(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      return true;
    }

    if (event.key === "ArrowDown") this.moveBy(1);
    else if (event.key === "ArrowUp") this.moveBy(-1);
    else if (event.key === "Tab") this.cycleType(types, event.shiftKey ? -1 : 1);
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
