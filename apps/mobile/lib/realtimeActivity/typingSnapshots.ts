import { Duration } from "effect";

const MIN_TYPING_DISPLAY = Duration.seconds(1);

export const EMPTY_MEMBER_IDS: ReadonlyArray<string> = [];

export const sameMemberIds = (a: ReadonlyArray<string>, b: ReadonlyArray<string>) =>
  a.length === b.length && a.every((memberId, index) => memberId === b[index]);

export class TypingSnapshots {
  #byScopeKey: Record<string, ReadonlyArray<string>> = {};
  #clearTimers = new Map<string, ReturnType<typeof setTimeout>>();
  #firstSeenAt = new Map<string, number>();

  #emit: () => void;

  constructor(emit: () => void) {
    this.#emit = emit;
  }

  get(key: string) {
    return this.#byScopeKey[key] ?? EMPTY_MEMBER_IDS;
  }

  apply(key: string, memberIds: ReadonlyArray<string>) {
    const clearTimer = this.#clearTimers.get(key);
    if (clearTimer) clearTimeout(clearTimer);
    this.#clearTimers.delete(key);

    if (memberIds.length > 0) {
      if (!this.#firstSeenAt.has(key)) this.#firstSeenAt.set(key, Date.now());
      this.#set(key, memberIds);
      return;
    }

    if (!this.#byScopeKey[key]?.length) return;
    this.#scheduleMinDisplayClear(key);
  }

  clear(key: string) {
    const timer = this.#clearTimers.get(key);
    if (timer) clearTimeout(timer);
    this.#clearTimers.delete(key);
    this.#firstSeenAt.delete(key);
    if (!(key in this.#byScopeKey)) return;
    delete this.#byScopeKey[key];
    this.#emit();
  }

  clearAllSilently() {
    for (const timer of this.#clearTimers.values()) clearTimeout(timer);
    this.#clearTimers.clear();
    this.#firstSeenAt.clear();

    const hadSnapshots = Object.keys(this.#byScopeKey).length > 0;
    this.#byScopeKey = {};
    return hadSnapshots;
  }

  #set(key: string, memberIds: ReadonlyArray<string>) {
    const previous = this.#byScopeKey[key];
    if (previous && sameMemberIds(previous, memberIds)) return;
    this.#byScopeKey[key] = memberIds;
    this.#emit();
  }

  #scheduleMinDisplayClear(key: string) {
    const firstSeenAt = this.#firstSeenAt.get(key) ?? Date.now();
    const remaining = Duration.toMillis(MIN_TYPING_DISPLAY) - (Date.now() - firstSeenAt);
    if (remaining <= 0) {
      this.clear(key);
      return;
    }
    this.#clearTimers.set(
      key,
      setTimeout(() => this.clear(key), remaining),
    );
  }
}
