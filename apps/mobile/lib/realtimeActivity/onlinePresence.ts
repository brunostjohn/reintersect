import type { OnlineChanged, OnlineSnapshot } from "@reintersect/effect/schema/realtimeActivity";
import { AwayTimer } from "./awayTimer";

export class OnlinePresence {
  #idleMemberIds = new Set<string>();
  #listeners = new Set<() => void>();
  #memberIds = new Set<string>();
  #online = false;

  #away: AwayTimer;
  #onIdleChange: () => void;

  constructor(onIdleChange: () => void) {
    this.#onIdleChange = onIdleChange;
    this.#away = new AwayTimer(() => this.#handleAwayChange());
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  get online() {
    return this.#online;
  }

  get idle() {
    return this.#online && this.#away.away;
  }

  isOnline(memberId: string) {
    return this.#memberIds.has(memberId);
  }

  isIdle(memberId: string) {
    return this.isOnline(memberId) && this.#idleMemberIds.has(memberId);
  }

  markActivity() {
    this.#away.markActivity();
  }

  setOnline(online: boolean) {
    if (online === this.#online) return;

    this.#online = online;
    if (!online) this.#clear();
    this.#emit();
  }

  apply(event: OnlineSnapshot | OnlineChanged) {
    if (!this.#online) return;

    if (event.kind === "onlineSnapshot") {
      this.#memberIds = new Set(event.memberIds);
      this.#idleMemberIds = new Set(event.idleMemberIds ?? []);
      this.#emit();
      return;
    }

    for (const memberId of event.offlineMemberIds) {
      this.#memberIds.delete(memberId);
      this.#idleMemberIds.delete(memberId);
    }
    for (const memberId of event.activeMemberIds ?? []) this.#idleMemberIds.delete(memberId);
    for (const memberId of event.onlineMemberIds) this.#memberIds.add(memberId);
    for (const memberId of event.idleMemberIds ?? []) this.#idleMemberIds.add(memberId);
    this.#emit();
  }

  dispose() {
    this.#away.dispose();
    this.setOnline(false);
  }

  #clear() {
    this.#memberIds = new Set();
    this.#idleMemberIds = new Set();
  }

  #emit() {
    for (const listener of this.#listeners) listener();
  }

  #handleAwayChange() {
    if (!this.#online) return;

    this.#emit();
    this.#onIdleChange();
  }
}
