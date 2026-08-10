import {
  getHistoryStateServerSnapshot,
  getHistoryStateSnapshot,
  type ScrollHistoryState,
  subscribeHistoryState,
  updateHistoryState,
} from "@reintersect/zero-virtual/core";
import { on } from "svelte/events";
import { createSubscriber } from "svelte/reactivity";
import { ContentStable } from "./contentStable.svelte";

const DEFAULT_KEY = "scrollState";

const hasNavigationAPI = () => typeof globalThis !== "undefined" && "navigation" in globalThis;

const liveState = () =>
  (hasNavigationAPI() ? getHistoryStateSnapshot() : getHistoryStateServerSnapshot()) as
    | Record<string, unknown>
    | null
    | undefined;

interface PendingWrite<TStartRow> {
  value: ScrollHistoryState<TStartRow> | null | undefined;
  lastWritten: string | undefined;
}

export class HistoryScrollState<TStartRow> {
  #getKey: () => string;
  #subscribe: () => void;
  #stable: ContentStable<ScrollHistoryState<TStartRow> | null>;
  #pending: PendingWrite<TStartRow> = { value: undefined, lastWritten: undefined };

  constructor(key: string | (() => string) = DEFAULT_KEY) {
    const readKey = typeof key === "function" ? key : () => key;
    let lastKey = DEFAULT_KEY;
    this.#getKey = () => {
      try {
        lastKey = readKey();
      } catch {
        return lastKey;
      }
      return lastKey;
    };
    this.#subscribe = createSubscriber((update) => subscribeHistoryState(update));

    this.#stable = new ContentStable(() => {
      this.#subscribe();
      return this.#read();
    });

    $effect(() => {
      const flush = () => this.flush();
      const navigationTarget = hasNavigationAPI()
        ? (globalThis as unknown as { navigation: EventTarget }).navigation
        : undefined;

      const offPageHide = on(window, "pagehide", flush);
      const offNavigate = navigationTarget ? on(navigationTarget, "navigate", flush) : undefined;

      return () => {
        offPageHide();
        offNavigate?.();
        this.flush();
      };
    });
  }

  #read() {
    return (liveState()?.[this.#getKey()] ?? null) as ScrollHistoryState<TStartRow> | null;
  }

  get current() {
    return this.#stable.current;
  }

  set current(next: ScrollHistoryState<TStartRow> | null) {
    if (!hasNavigationAPI()) return;

    this.#pending.value = next;
  }

  flush() {
    const pending = this.#pending;
    if (pending.value === undefined || !hasNavigationAPI()) return;

    const next = pending.value;
    pending.value = undefined;

    const snapshot = next && $state.snapshot(next);
    const serialized = JSON.stringify(snapshot);
    if (serialized === pending.lastWritten) return;

    pending.lastWritten = serialized;
    updateHistoryState({ ...liveState(), [this.#getKey()]: snapshot });
  }
}

export const useHistoryScrollState = <TStartRow>(key?: string | (() => string)) =>
  new HistoryScrollState<TStartRow>(key);
