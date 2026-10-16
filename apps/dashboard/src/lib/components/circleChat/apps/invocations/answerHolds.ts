import type { AppInvocationRow } from "./types";
import { Array } from "effect";
import { SvelteMap } from "svelte/reactivity";
import { isPendingInvocation } from "./invocationPresentation";

export const ANSWER_HOLD_MS = 4000;

export class AnswerHolds {
  readonly #held = new SvelteMap<string, AppInvocationRow>();
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  #pending: ReadonlyArray<AppInvocationRow> = [];

  missingFrom(live: ReadonlyArray<AppInvocationRow>) {
    const liveIds = new Set(Array.map(live, ({ id }) => id));

    return Array.filter([...this.#held.values(), ...this.#pending], (row) => !liveIds.has(row.id));
  }

  settle(live: ReadonlyArray<AppInvocationRow>) {
    const liveIds = new Set(Array.map(live, ({ id }) => id));

    Array.forEach(Array.fromIterable(this.#held.keys()), (id) => {
      if (liveIds.has(id)) this.#release(id);
    });
    Array.forEach(this.#pending, (row) => {
      if (!liveIds.has(row.id)) this.#hold(row);
    });
    this.#pending = Array.filter(live, isPendingInvocation);
  }

  clear() {
    Array.forEach(Array.fromIterable(this.#timers.values()), clearTimeout);
    this.#timers.clear();
    this.#held.clear();
    this.#pending = [];
  }

  #hold(row: AppInvocationRow) {
    this.#held.set(row.id, row);
    this.#timers.set(
      row.id,
      setTimeout(() => this.#release(row.id), ANSWER_HOLD_MS),
    );
  }

  #release(id: string) {
    clearTimeout(this.#timers.get(id));
    this.#timers.delete(id);
    this.#held.delete(id);
  }
}
