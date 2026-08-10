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
  readonly key: string;
  readonly value: ScrollHistoryState<TStartRow> | null;
}

export class HistoryScrollState<TStartRow> {
  #getKey: () => string;
  #subscribe: () => void;
  #stable: ContentStable<ScrollHistoryState<TStartRow> | null>;
  #pending: PendingWrite<TStartRow> | undefined;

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

    const key = this.#getKey();
    const pending = this.#pending;
    if (pending !== undefined && pending.key !== key) this.flush();

    this.#pending = { key, value: next };
  }

  flush() {
    const pending = this.#pending;
    if (pending === undefined || !hasNavigationAPI()) return;

    const { key, value: next } = pending;
    const snapshot = next && $state.snapshot(next);
    const serialized = JSON.stringify(snapshot);
    const state = liveState();
    if (serialized === JSON.stringify(state?.[key] ?? null)) {
      if (this.#pending === pending) this.#pending = undefined;
      return;
    }

    updateHistoryState({ ...state, [key]: snapshot });
    if (this.#pending === pending) this.#pending = undefined;
  }
}

export const useHistoryScrollState = <TStartRow>(key?: string | (() => string)) =>
  new HistoryScrollState<TStartRow>(key);
