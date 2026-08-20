import type { RowKey } from "./types";

export type RunEdge = "start" | "end";

export interface RowRunOptions<TRow> {
  keyOf: (row: TRow) => RowKey;
}

export class RowRun<TRow> {
  readonly #keyOf: (row: TRow) => RowKey;
  #rows = $state.raw<readonly TRow[]>([]);
  #provenStart = $state(false);
  #provenEnd = $state(false);
  readonly #posByKey: ReadonlyMap<RowKey, number>;

  constructor(options: RowRunOptions<TRow>) {
    this.#keyOf = options.keyOf;
    this.#posByKey = $derived.by(
      () => new Map(this.#rows.map((row, index) => [this.#keyOf(row), index])),
    );
  }

  get rows() {
    return this.#rows;
  }

  get length() {
    return this.#rows.length;
  }

  get provenStart() {
    return this.#provenStart;
  }

  get provenEnd() {
    return this.#provenEnd;
  }

  keyAt(index: number): RowKey | undefined {
    const row = this.#rows[index];
    return row === undefined ? undefined : this.#keyOf(row);
  }

  indexOfKey(key: RowKey): number | undefined {
    return this.#posByKey.get(key);
  }

  hasKey(key: RowKey): boolean {
    return this.#posByKey.has(key);
  }

  seed(rows: readonly TRow[], edge: RunEdge) {
    this.#rows = rows;
    this.#provenStart = edge === "start";
    this.#provenEnd = edge === "end";
  }

  reset(rows: readonly TRow[]) {
    this.#rows = rows;
    this.#provenStart = false;
    this.#provenEnd = false;
  }

  swap(rows: readonly TRow[]) {
    this.#rows = rows;
  }

  prepend(fresh: readonly TRow[]) {
    if (fresh.length === 0) return;
    this.#rows = [...fresh, ...this.#rows];
  }

  insertAt(index: number, row: TRow) {
    const bounded = Math.max(0, Math.min(index, this.#rows.length));
    this.#rows = [...this.#rows.slice(0, bounded), row, ...this.#rows.slice(bounded)];
  }

  append(fresh: readonly TRow[]) {
    if (fresh.length === 0) return;
    this.#rows = [...this.#rows, ...fresh];
  }

  absorb(updates: ReadonlyMap<RowKey, TRow>) {
    if (updates.size === 0) return;

    let changed = false;
    const swapped = this.#rows.map((row) => {
      const next = updates.get(this.#keyOf(row));
      if (next === undefined || Object.is(next, row)) return row;

      changed = true;
      return next;
    });
    if (changed) this.#rows = swapped;
  }

  removeKeys(keys: ReadonlySet<RowKey>) {
    if (keys.size === 0) return;

    const kept = this.#rows.filter((row) => !keys.has(this.#keyOf(row)));
    if (kept.length !== this.#rows.length) this.#rows = kept;
  }

  proveStart() {
    this.#provenStart = true;
  }

  proveEnd() {
    this.#provenEnd = true;
  }
}
