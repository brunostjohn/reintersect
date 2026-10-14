import type { OnlineChanged, OnlineSnapshot } from "@reintersect/effect/schema";

export interface AwaySignal {
  readonly current: boolean;
}

const replaceAll = (target: Record<string, true>, memberIds: ReadonlyArray<string>) => {
  const next = new Set(memberIds);

  for (const memberId of Object.keys(target)) {
    if (!next.has(memberId)) delete target[memberId];
  }
  for (const memberId of next) target[memberId] = true;
};

export class OnlinePresence {
  #memberIds = $state<Record<string, true>>({});
  #idleMemberIds = $state<Record<string, true>>({});
  #online = $state(false);

  #away: AwaySignal;
  #onOnlineChange: () => void;

  constructor(onOnlineChange: () => void, away: AwaySignal) {
    this.#onOnlineChange = onOnlineChange;
    this.#away = away;
  }

  get online() {
    return this.#online;
  }

  get idle() {
    return this.#online && this.#away.current;
  }

  isOnline(memberId: string) {
    return this.#memberIds[memberId] === true;
  }

  isIdle(memberId: string) {
    return this.isOnline(memberId) && this.#idleMemberIds[memberId] === true;
  }

  track() {
    this.#setOnline(true);

    return () => this.#setOnline(false);
  }

  apply(event: OnlineSnapshot | OnlineChanged) {
    if (!this.#online) return;

    if (event.kind === "onlineSnapshot") {
      replaceAll(this.#memberIds, event.memberIds);
      replaceAll(this.#idleMemberIds, event.idleMemberIds ?? []);
      return;
    }

    for (const memberId of event.offlineMemberIds) {
      delete this.#memberIds[memberId];
      delete this.#idleMemberIds[memberId];
    }
    for (const memberId of event.activeMemberIds ?? []) delete this.#idleMemberIds[memberId];
    for (const memberId of event.onlineMemberIds) this.#memberIds[memberId] = true;
    for (const memberId of event.idleMemberIds ?? []) this.#idleMemberIds[memberId] = true;
  }

  dispose() {
    this.#clear();
  }

  #clear() {
    replaceAll(this.#memberIds, []);
    replaceAll(this.#idleMemberIds, []);
  }

  #setOnline(online: boolean) {
    if (online === this.#online) return;

    this.#online = online;
    if (!online) this.#clear();
    this.#onOnlineChange();
  }
}
