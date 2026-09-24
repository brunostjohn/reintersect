import { Schema } from "effect";
import { PersistedState } from "runed";

export const DISMISSED_REPLY_HINTS_STORAGE_PREFIX =
  "reintersect::preferences::dismissed-reply-hints";

export const DISMISSED_REPLY_HINTS_LIMIT = 200;

export const dismissedReplyHintsStorageKey = (userId: string) =>
  `${DISMISSED_REPLY_HINTS_STORAGE_PREFIX}::${userId}`;

const isDismissedList = Schema.is(Schema.Array(Schema.String));

class DismissedReplyHintsStore {
  #userId: string | null = null;
  #stored = $state<PersistedState<unknown> | null>(null);

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;
    this.#stored = new PersistedState<unknown>(dismissedReplyHintsStorageKey(userId), []);
  }

  #read() {
    const stored = this.#stored?.current;

    return isDismissedList(stored) ? stored : [];
  }

  isDismissed(replyId: string) {
    return this.#read().includes(replyId);
  }

  dismiss(replyId: string) {
    const stored = this.#stored;
    if (stored === null) return;

    const kept = this.#read().filter((dismissed) => dismissed !== replyId);

    stored.current = [replyId, ...kept].slice(0, DISMISSED_REPLY_HINTS_LIMIT);
  }
}

const dismissedReplyHintsStore = new DismissedReplyHintsStore();

export const useDismissedReplyHints = () => dismissedReplyHintsStore;
