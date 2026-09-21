import type { RowKey } from "./types";
import { on } from "svelte/events";

export interface HistorySeed<TStartRow> {
  anchorKey: RowKey;
  anchorStartRow: TStartRow;
  offsetWithinAnchor: number;
  contextHash: string;
  savedAt: number;
}

export interface AnchorCapture<TStartRow> {
  anchorKey: RowKey;
  anchorStartRow: TStartRow;
  offsetWithinAnchor: number;
}

export interface HistoryAnchorOptions<TStartRow> {
  historyKey: () => string | undefined;
  contextHash: () => string;
  getScrollElement: () => HTMLElement | null;
  captureAnchor: () => AnchorCapture<TStartRow> | null;
  suppressed: () => boolean;
}

interface NavigationEntryLike {
  getState: () => unknown;
}

interface NavigationLike {
  currentEntry?: NavigationEntryLike | null;
  updateCurrentEntry: (options: { state: unknown }) => void;
}

const navigationOf = (): NavigationLike | null => {
  const holder = globalThis as { navigation?: NavigationLike };
  return holder.navigation ?? null;
};

const storageKeyOf = (historyKey: string) => `zvl:${historyKey}`;

const isSeed = <TStartRow>(value: unknown): value is HistorySeed<TStartRow> => {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Partial<HistorySeed<TStartRow>>;
  return (
    (typeof candidate.anchorKey === "string" || typeof candidate.anchorKey === "number") &&
    candidate.anchorStartRow !== undefined &&
    typeof candidate.offsetWithinAnchor === "number" &&
    typeof candidate.contextHash === "string"
  );
};

export class HistoryAnchor<TStartRow> {
  readonly #options: HistoryAnchorOptions<TStartRow>;

  constructor(options: HistoryAnchorOptions<TStartRow>) {
    this.#options = options;

    $effect(() => {
      const scroller = options.getScrollElement();
      if (scroller === null || options.historyKey() === undefined) return;

      const offScrollEnd = on(scroller, "scrollend", () => this.capture());
      const offPageHide = on(window, "pagehide", () => this.capture());
      return () => {
        offScrollEnd();
        offPageHide();
      };
    });
  }

  readSeed(): HistorySeed<TStartRow> | null {
    const historyKey = this.#options.historyKey();
    const navigation = navigationOf();
    if (historyKey === undefined || navigation === null) return null;

    const state = navigation.currentEntry?.getState();
    if (typeof state !== "object" || state === null) return null;

    const stored = (state as Record<string, unknown>)[storageKeyOf(historyKey)];
    if (!isSeed<TStartRow>(stored)) return null;
    if (stored.contextHash !== this.#options.contextHash()) return null;

    return stored;
  }

  capture() {
    const historyKey = this.#options.historyKey();
    const navigation = navigationOf();
    if (historyKey === undefined || navigation === null) return;
    const entry = navigation.currentEntry;
    if (entry === null || entry === undefined) return;
    if (this.#options.suppressed()) return;

    const anchor = this.#options.captureAnchor();
    if (anchor === null) return;

    const seed: HistorySeed<TStartRow> = {
      ...anchor,
      contextHash: this.#options.contextHash(),
      savedAt: Date.now(),
    };
    const state = entry.getState();
    const base = typeof state === "object" && state !== null ? (state as object) : {};
    navigation.updateCurrentEntry({ state: { ...base, [storageKeyOf(historyKey)]: seed } });
  }
}
