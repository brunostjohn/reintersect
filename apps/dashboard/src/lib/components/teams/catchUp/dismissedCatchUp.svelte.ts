import { Schema } from "effect";
import { PersistedState } from "runed";

export const DISMISSED_CATCH_UP_STORAGE_PREFIX = "reintersect::preferences::dismissed-catch-up";

export const DISMISSED_CATCH_UP_LIMIT = 100;

export const dismissedCatchUpStorageKey = (userId: string) =>
  `${DISMISSED_CATCH_UP_STORAGE_PREFIX}::${userId}`;

const isDismissedList = Schema.is(
  Schema.Array(Schema.Struct({ circleId: Schema.String, fingerprint: Schema.String })),
);

class DismissedCatchUpStore {
  #userId: string | null = null;
  #stored = $state<PersistedState<unknown> | null>(null);

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;

    try {
      this.#stored = new PersistedState<unknown>(dismissedCatchUpStorageKey(userId), []);
    } catch {
      this.#stored = null;
    }
  }

  #read() {
    try {
      const stored = this.#stored?.current;

      return isDismissedList(stored) ? stored : [];
    } catch {
      return [];
    }
  }

  isDismissed(circleId: string, fingerprint: string) {
    return this.#read().some(
      (entry) => entry.circleId === circleId && entry.fingerprint === fingerprint,
    );
  }

  dismiss(circleId: string, fingerprint: string) {
    const stored = this.#stored;
    if (stored === null) return;

    const kept = this.#read().filter((entry) => entry.circleId !== circleId);

    try {
      stored.current = [{ circleId, fingerprint }, ...kept].slice(0, DISMISSED_CATCH_UP_LIMIT);
    } catch {
      return;
    }
  }
}

const dismissedCatchUpStore = new DismissedCatchUpStore();

export const useDismissedCatchUp = () => dismissedCatchUpStore;
