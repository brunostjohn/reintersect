import { Schema } from "effect";
import { PersistedState } from "runed";
import { hasContext } from "svelte";
import { AUTH_CTX_KEY, useAuthContext } from "$lib/components/authGuard/context";
import { PANEL_DEFAULT_SIZE } from "$lib/components/calls/panel/panelSizing";

export const CALL_PANEL_WIDTH_STORAGE_PREFIX = "reintersect::preferences::call-panel-width";

const StoredWidthSchema = Schema.Struct({ size: Schema.Number });

const isStoredWidth = Schema.is(StoredWidthSchema);

export const callPanelWidthStorageKey = (userId: string) =>
  `${CALL_PANEL_WIDTH_STORAGE_PREFIX}::${userId}`;

export const clampCallPanelSize = (size: number) =>
  Number.isFinite(size) && size > 0 ? Math.min(100, size) : PANEL_DEFAULT_SIZE;

class CallPanelWidth {
  readonly #stored: PersistedState<unknown> | undefined;

  constructor(userId: string | undefined) {
    this.#stored =
      userId === undefined
        ? undefined
        : new PersistedState<unknown>(callPanelWidthStorageKey(userId), {
            size: PANEL_DEFAULT_SIZE,
          });
  }

  get size() {
    const stored = this.#stored?.current;

    return isStoredWidth(stored) ? clampCallPanelSize(stored.size) : PANEL_DEFAULT_SIZE;
  }

  setSize = (size: number) => {
    const next = clampCallPanelSize(size);

    if (this.#stored !== undefined && next !== this.size) this.#stored.current = { size: next };
  };
}

export const useCallPanelWidth = () =>
  new CallPanelWidth(hasContext(AUTH_CTX_KEY) ? useAuthContext().userId : undefined);
