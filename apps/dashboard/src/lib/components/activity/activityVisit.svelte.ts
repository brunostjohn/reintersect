import type { ActivityItemSource } from "./activityEntry";
import type { ActivityTab } from "./types";
import { SvelteMap } from "svelte/reactivity";

interface ActivityPlacement {
  readonly tab: ActivityTab;
  readonly urgency: number;
  readonly reasonAt: number;
  readonly lastEventAt: number;
}

export class ActivityVisit {
  readonly #placements = new SvelteMap<string, ActivityPlacement>();

  #dismissed: { id: string; placement: ActivityPlacement } | undefined;

  get ids() {
    return [...this.#placements.keys()];
  }

  remember(row: ActivityItemSource, tab: ActivityTab) {
    if (this.#placements.has(row.id) || row.state === "done" || row.state === "snoozed") return;

    this.#placements.set(row.id, {
      tab,
      urgency: row.urgency,
      reasonAt: row.reasonAt,
      lastEventAt: row.lastEventAt,
    });
  }

  dismiss(id: string) {
    const placement = this.#placements.get(id);

    this.#dismissed = placement === undefined ? undefined : { id, placement };
    this.#placements.delete(id);
  }

  restore(id: string) {
    if (this.#dismissed?.id !== id) return;

    this.#placements.set(id, this.#dismissed.placement);
    this.#dismissed = undefined;
  }

  retained<TRow extends ActivityItemSource>(rows: readonly TRow[], tab: ActivityTab) {
    return rows.filter(
      (row) => row.state !== "snoozed" && this.#placements.get(row.id)?.tab === tab,
    );
  }

  compare(a: ActivityItemSource, b: ActivityItemSource, tab: ActivityTab) {
    const leftPlacement = this.#placements.get(a.id);
    const rightPlacement = this.#placements.get(b.id);
    const left = leftPlacement?.tab === tab ? leftPlacement : a;
    const right = rightPlacement?.tab === tab ? rightPlacement : b;

    return tab === "needsYou"
      ? right.urgency - left.urgency || right.reasonAt - left.reasonAt || b.id.localeCompare(a.id)
      : right.lastEventAt - left.lastEventAt || b.id.localeCompare(a.id);
  }

  rows<TRow extends ActivityItemSource>(
    live: readonly TRow[],
    retained: readonly TRow[],
    tab: ActivityTab,
  ) {
    const ids = new Set(live.map(({ id }) => id));

    return [...live, ...retained.filter(({ id }) => !ids.has(id))].sort((a, b) =>
      this.compare(a, b, tab),
    );
  }
}
