import type { CirclePaneKind } from "./types";
import { Schema } from "effect";
import { PersistedState } from "runed";
import { useAuthContext } from "$lib/components/authGuard/context";
import { PANEL_MAX_PERCENT, PANEL_MIN_PERCENT } from "$lib/preferences/conversationPanel.svelte";

export const CIRCLE_PANE_STORAGE_PREFIXES: Record<CirclePaneKind, string> = {
  conversation: "reintersect::preferences::circle-pane-width::v2",
  about: "reintersect::preferences::circle-about-pane-width",
};

export const THREAD_PANE_DEFAULT_PERCENT = 45;

export const THREAD_PANE_MIN_WIDTH = 440;

export const THREAD_PANE_MAX_WIDTH = 720;

const StoredWidthSchema = Schema.Struct({ size: Schema.Finite });

const isStoredWidth = Schema.is(StoredWidthSchema);

export const circlePaneStorageKey = (kind: CirclePaneKind, userId: string) =>
  `${CIRCLE_PANE_STORAGE_PREFIXES[kind]}::${userId}`;

export const clampPaneSize = (size: number) =>
  Math.min(PANEL_MAX_PERCENT, Math.max(PANEL_MIN_PERCENT, size));

export const threadPaneDefaultSize = (groupWidth: number) => {
  if (groupWidth <= 0) return THREAD_PANE_DEFAULT_PERCENT;

  const width = Math.min(
    THREAD_PANE_MAX_WIDTH,
    Math.max(THREAD_PANE_MIN_WIDTH, (groupWidth * THREAD_PANE_DEFAULT_PERCENT) / 100),
  );

  return clampPaneSize((width / groupWidth) * 100);
};

class StoredPaneWidth {
  readonly #stored: PersistedState<unknown>;

  constructor(key: string) {
    this.#stored = new PersistedState<unknown>(key, null);
  }

  get size() {
    const stored = this.#stored.current;

    return isStoredWidth(stored) ? clampPaneSize(stored.size) : undefined;
  }

  setSize = (size: number) => {
    const next = clampPaneSize(size);

    if (next !== this.size) this.#stored.current = { size: next };
  };
}

export const useCirclePaneWidths = () => {
  const { userId } = useAuthContext();

  return {
    conversation: new StoredPaneWidth(circlePaneStorageKey("conversation", userId)),
    about: new StoredPaneWidth(circlePaneStorageKey("about", userId)),
  };
};
