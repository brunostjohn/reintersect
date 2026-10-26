import type { ActivityItemSource } from "./activityEntry";
import { SvelteMap } from "svelte/reactivity";

export class ActivityVisit {
  readonly #placements = new SvelteMap<string, number>();

  #dismissed: { id: string; lastEventAt: number } | undefined;

  get ids() {
    return [...this.#placements.keys()];
  }

  remember(row: ActivityItemSource) {
    if (this.#placements.has(row.id) || isHidden(row)) return;

    this.#placements.set(row.id, row.lastEventAt);
  }

  dismiss(id: string) {
    const lastEventAt = this.#placements.get(id);

    this.#dismissed = lastEventAt === undefined ? undefined : { id, lastEventAt };
    this.#placements.delete(id);
  }

  restore(id: string) {
    if (this.#dismissed?.id !== id) return;

    this.#placements.set(id, this.#dismissed.lastEventAt);
    this.#dismissed = undefined;
  }

  forget() {
    this.#placements.clear();
    this.#dismissed = undefined;
  }

  retained<TRow extends ActivityItemSource>(rows: readonly TRow[]) {
    return rows.filter((row) => !isHidden(row) && this.#placements.has(row.id));
  }

  compare(a: ActivityItemSource, b: ActivityItemSource) {
    const left = this.#placements.get(a.id) ?? a.lastEventAt;
    const right = this.#placements.get(b.id) ?? b.lastEventAt;

    return right - left || b.id.localeCompare(a.id);
  }

  rows<TRow extends ActivityItemSource>(live: readonly TRow[], retained: readonly TRow[]) {
    const ids = new Set(live.map(({ id }) => id));

    return [...live, ...retained.filter(({ id }) => !ids.has(id))].sort((a, b) =>
      this.compare(a, b),
    );
  }
}

const isHidden = (row: ActivityItemSource) =>
  (row.deletedAt ?? null) !== null || (row.snoozedUntil ?? null) !== null;
