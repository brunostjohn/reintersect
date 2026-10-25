import type { CallLiveStoreOptions } from "./types";
import { CallLiveStore } from "./callLiveStore.svelte";

export class CallLiveView {
  readonly #live: CallLiveStore;

  constructor(options: CallLiveStoreOptions) {
    this.#live = new CallLiveStore(options);
  }

  protected get live() {
    return this.#live;
  }

  get transcript() {
    return this.#live.transcript;
  }

  get echoes() {
    return this.#live.echoes;
  }

  get listener() {
    return this.#live.listener;
  }

  get seededEchoIds() {
    return this.#live.seededEchoIds;
  }

  get headline() {
    return this.#live.headline;
  }

  get moments() {
    return this.#live.moments;
  }

  get agenda() {
    return this.#live.agenda;
  }

  get doIts() {
    return this.#live.doIts;
  }

  get items() {
    return this.#live.items;
  }

  get topics() {
    return this.#live.topics;
  }

  get offRecord() {
    return this.#live.offRecord;
  }

  get voices() {
    return this.#live.voices;
  }

  get trackModes() {
    return this.#live.trackModes;
  }

  dismissItem = (itemId: string) => this.#live.dismissItem(itemId);

  reassignItem = (itemId: string, identity: string) => this.#live.reassignItem(itemId, identity);
}
