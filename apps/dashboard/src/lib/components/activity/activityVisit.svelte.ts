import type { ActivityItemSource } from "./activityEntry";
import { Array, Option } from "effect";
import { SvelteMap, SvelteSet } from "svelte/reactivity";

interface Staged<TRow> {
  readonly row: TRow;
  readonly lastEventAt: number;
}

export class ActivityVisit<TRow extends ActivityItemSource = ActivityItemSource> {
  readonly #kept = new SvelteMap<string, number>();
  readonly #staged = new SvelteMap<string, Staged<TRow>>();
  readonly #shown = new Map<string, number>();
  readonly #above = new SvelteSet<string>();

  #newest = Number.NEGATIVE_INFINITY;

  #dismissed: { id: string; lastEventAt: number } | undefined;

  get ids() {
    return [...new Set([...this.#kept.keys(), ...this.#staged.keys()])];
  }

  get waiting() {
    return this.#staged.size + this.#above.size;
  }

  waitingIn(rows: readonly TRow[]) {
    const ids = new Set(rows.map(({ id }) => id));

    return [...this.#staged.keys(), ...this.#above].filter((id) => ids.has(id)).length;
  }

  remember(row: TRow) {
    if (this.#kept.has(row.id) || isHidden(row)) return;

    this.#kept.set(row.id, this.#placementOf(row));
  }

  observe(live: readonly TRow[], atTop: boolean) {
    const started = this.#shown.size > 0;

    for (const row of live) {
      const shown = this.#shown.get(row.id);

      if (shown === undefined && started && !atTop && row.lastEventAt > this.#newest) {
        this.#above.add(row.id);
      }
      if (shown !== undefined && !atTop && row.lastEventAt > shown && !this.#staged.has(row.id)) {
        this.#staged.set(row.id, { row, lastEventAt: shown });
      }
      if (atTop || shown === undefined) this.#shown.set(row.id, row.lastEventAt);
    }

    this.#newest = Math.max(this.#newest, ...this.#shown.values());
    if (atTop) this.release();
  }

  release() {
    for (const [id, { row }] of this.#staged) this.#shown.set(id, row.lastEventAt);
    this.#staged.clear();
    this.#above.clear();
  }

  dismiss(id: string) {
    const lastEventAt = this.#kept.get(id) ?? this.#staged.get(id)?.lastEventAt;

    this.#dismissed = lastEventAt === undefined ? undefined : { id, lastEventAt };
    this.#kept.delete(id);
    this.#staged.delete(id);
  }

  dismissAll(ids: readonly string[]) {
    const kept = new Map(Array.filterMap(ids, (id) => placementOf(this.#kept, id)));

    for (const id of ids) {
      this.#kept.delete(id);
      this.#staged.delete(id);
    }

    return kept;
  }

  restoreAll(kept: ReadonlyMap<string, number>) {
    for (const [id, lastEventAt] of kept) this.#kept.set(id, lastEventAt);
  }

  restore(id: string) {
    if (this.#dismissed?.id !== id) return;

    this.#kept.set(id, this.#dismissed.lastEventAt);
    this.#dismissed = undefined;
  }

  forget() {
    this.#kept.clear();
    this.#staged.clear();
    this.#above.clear();
    this.#shown.clear();
    this.#newest = Number.NEGATIVE_INFINITY;
    this.#dismissed = undefined;
  }

  retained(rows: readonly TRow[]) {
    const fresh = new Map(rows.map((row) => [row.id, row]));

    return this.ids.flatMap((id) => {
      const row = fresh.get(id) ?? this.#staged.get(id)?.row;

      return row === undefined || isHidden(row) ? [] : [row];
    });
  }

  compare(a: ActivityItemSource, b: ActivityItemSource) {
    const left = this.#placementOf(a);
    const right = this.#placementOf(b);

    return right - left || b.id.localeCompare(a.id);
  }

  rows(live: readonly TRow[], retained: readonly TRow[]) {
    const held = new Set(retained.map(({ id }) => id));

    return [...live.filter(({ id }) => !held.has(id)), ...retained].sort((a, b) =>
      this.compare(a, b),
    );
  }

  #placementOf(row: ActivityItemSource) {
    return this.#staged.get(row.id)?.lastEventAt ?? this.#kept.get(row.id) ?? row.lastEventAt;
  }
}

const isHidden = (row: ActivityItemSource) =>
  (row.deletedAt ?? null) !== null ||
  (row.snoozedUntil ?? null) !== null ||
  row.snoozeUntilReply === true;

const placementOf = (kept: ReadonlyMap<string, number>, id: string) =>
  Option.map(Option.fromNullable(kept.get(id)), (lastEventAt) => [id, lastEventAt] as const);
