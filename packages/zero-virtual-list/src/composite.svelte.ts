import type { RowRun } from "./run.svelte";
import type { RowKey } from "./types";

const TAIL_SIGNATURE_SEPARATOR = "\0";

export interface CompositeRowsOptions<TRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  tailRows: () => readonly TRow[];
  compareRows?: ((a: TRow, b: TRow) => number) | undefined;
  isRetired?: ((row: TRow) => boolean) | undefined;
}

interface HandoverMerge<TRow> {
  rows: readonly TRow[];
  cursor: number;
}

export class CompositeRows<TRow> {
  readonly #run: RowRun<TRow>;
  readonly #keyOf: (row: TRow) => RowKey;
  readonly #tailRows: () => readonly TRow[];
  readonly #compareRows: ((a: TRow, b: TRow) => number) | undefined;
  readonly #isRetired: ((row: TRow) => boolean) | undefined;
  #composedTail: readonly TRow[] = [];
  #placedIndices: readonly number[] = [];
  readonly #tail: readonly TRow[];
  readonly #tailIndices: readonly number[];
  readonly #tailLength: number;
  readonly #tailSignature: string;

  constructor({ run, keyOf, tailRows, compareRows, isRetired }: CompositeRowsOptions<TRow>) {
    this.#run = run;
    this.#keyOf = keyOf;
    this.#tailRows = tailRows;
    this.#compareRows = compareRows;
    this.#isRetired = isRetired;
    this.#tail = $derived.by(() => {
      const live = this.#tailRows().filter((row) => !this.#run.hasKey(this.#keyOf(row)));
      const composed = this.#withAwaitingHandover(live);

      this.#composedTail =
        this.#compareRows === undefined ? composed : [...composed].sort(this.#compareRows);

      return this.#composedTail;
    });
    this.#tailIndices = $derived.by(() => {
      const compare = this.#compareRows;
      const runLength = this.#run.length;
      const placed = this.#tail.map(
        (row, offset) =>
          offset + (compare === undefined ? runLength : this.#insertionPoint(row, compare)),
      );
      const previous = this.#placedIndices;
      if (placed.length === previous.length && placed.every((index, at) => index === previous[at]))
        return previous;

      this.#placedIndices = placed;
      return placed;
    });
    this.#tailLength = $derived(this.#tail.length);
    this.#tailSignature = $derived(
      this.#tail.map((row) => String(this.#keyOf(row))).join(TAIL_SIGNATURE_SEPARATOR),
    );
  }

  #withAwaitingHandover(live: readonly TRow[]) {
    const composedKeys = new Set(this.#composedTail.map((row) => this.#keyOf(row)));
    const replaced =
      this.#isRetired === undefined && live.some((row) => !composedKeys.has(this.#keyOf(row)));
    if (replaced) return live;

    const liveIndices = new Map(live.map((row, index) => [this.#keyOf(row), index]));
    const awaiting = new Set(
      this.#composedTail.filter((row) => {
        const key = this.#keyOf(row);
        return !(liveIndices.has(key) || this.#run.hasKey(key) || this.#isRetired?.(row) === true);
      }),
    );
    if (awaiting.size === 0) return live;

    const merged = this.#composedTail.reduce<HandoverMerge<TRow>>(
      (merge, row) => {
        if (awaiting.has(row)) return { rows: [...merge.rows, row], cursor: merge.cursor };

        const liveIndex = liveIndices.get(this.#keyOf(row));
        if (liveIndex === undefined || liveIndex < merge.cursor) return merge;

        return {
          rows: [...merge.rows, ...live.slice(merge.cursor, liveIndex + 1)],
          cursor: liveIndex + 1,
        };
      },
      { rows: [], cursor: 0 },
    );
    return [...merged.rows, ...live.slice(merged.cursor)];
  }

  #insertionPoint(row: TRow, compare: (a: TRow, b: TRow) => number) {
    const { rows } = this.#run;
    const search = (low: number, high: number): number => {
      if (low >= high) return low;

      const middle = Math.floor((low + high) / 2);
      return compare(row, rows[middle]) < 0 ? search(low, middle) : search(middle + 1, high);
    };
    return search(0, rows.length);
  }

  #tailOffsetBefore(index: number) {
    const found = this.#tailIndices.findIndex((tailIndex) => tailIndex >= index);
    return found === -1 ? this.#tailIndices.length : found;
  }

  get runRows() {
    return this.#run.rows;
  }

  get tail() {
    return this.#tail;
  }

  get tailIndices() {
    return this.#tailIndices;
  }

  get tailSignature() {
    return this.#tailSignature;
  }

  get length() {
    return this.#run.length + this.#tailLength;
  }

  at(index: number): TRow | undefined {
    const offset = this.#tailOffsetBefore(index);
    return this.#tailIndices[offset] === index
      ? this.#tail[offset]
      : this.#run.rows[index - offset];
  }

  keyAt(index: number): RowKey | undefined {
    const row = this.at(index);
    return row === undefined ? undefined : this.#keyOf(row);
  }

  indexOfKey(key: RowKey): number | undefined {
    const runIndex = this.#run.indexOfKey(key);
    if (runIndex !== undefined) {
      const after = this.#tailIndices.findIndex(
        (tailIndex, offset) => tailIndex - offset > runIndex,
      );
      return runIndex + (after === -1 ? this.#tailIndices.length : after);
    }

    const tailOffset = this.#tail.findIndex((row) => this.#keyOf(row) === key);
    return tailOffset === -1 ? undefined : this.#tailIndices[tailOffset];
  }

  isTailIndex(index: number) {
    return this.#tailIndices.includes(index);
  }
}
