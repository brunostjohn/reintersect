import { Schema } from "effect";
import { PersistedState } from "runed";
import { useAuthContext } from "$lib/components/authGuard/context";
import { ACTIVITY_LIST_WIDTH_DEFAULT_PX, clampActivityListWidth } from "./activityListWidth";

export const ACTIVITY_LIST_WIDTH_STORAGE_PREFIX = "reintersect::preferences::activity-list-width";

export const activityListWidthStorageKey = (userId: string) =>
  `${ACTIVITY_LIST_WIDTH_STORAGE_PREFIX}::${userId}`;

const isStoredWidth = Schema.is(Schema.Number);

class ActivityListWidth {
  readonly #stored: PersistedState<unknown>;
  #pending: number | null = null;

  constructor(userId: string) {
    this.#stored = new PersistedState<unknown>(
      activityListWidthStorageKey(userId),
      ACTIVITY_LIST_WIDTH_DEFAULT_PX,
    );
  }

  get width() {
    const stored = this.#stored.current;

    return isStoredWidth(stored) ? clampActivityListWidth(stored) : ACTIVITY_LIST_WIDTH_DEFAULT_PX;
  }

  preview = (width: number) => {
    this.#pending = width;
  };

  discard = () => {
    this.#pending = null;
  };

  commit = () => {
    const pending = this.#pending;

    this.#pending = null;
    if (pending === null) return;

    const next = clampActivityListWidth(pending);

    if (next !== this.width) this.#stored.current = next;
  };
}

export const useActivityListWidth = () => new ActivityListWidth(useAuthContext().userId);
