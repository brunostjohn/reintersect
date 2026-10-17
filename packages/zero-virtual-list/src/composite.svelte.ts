import type { VisibleRange } from "./parkPager.svelte";
import type { RowRun, RunEdge } from "./run.svelte";
import type { RowKey } from "./types";

const TAIL_SIGNATURE_SEPARATOR = "\0";

export interface CompositeRowsOptions<TRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  tailRows: () => readonly TRow[];
  compareRows?: ((a: TRow, b: TRow) => number) | undefined;
  isRetired?: ((row: TRow) => boolean) | undefined;
  hiddenKeys?: (() => ReadonlySet<RowKey> | undefined) | undefined;
}

interface VisibleRun<TRow> {
  rows: readonly TRow[];
  runIndices: readonly number[] | null;
  indexByKey: ReadonlyMap<RowKey, number> | null;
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
  readonly #hiddenKeys: (() => ReadonlySet<RowKey> | undefined) | undefined;
  readonly #visible: VisibleRun<TRow>;
  #composedTail: readonly TRow[] = [];
  #placedIndices: readonly number[] = [];
  readonly #tail: readonly TRow[];
  readonly #tailIndices: readonly number[];
  readonly #tailLength: number;
  readonly #tailSignature: string;

  constructor({
    run,
    keyOf,
    tailRows,
    compareRows,
    isRetired,
    hiddenKeys,
  }: CompositeRowsOptions<TRow>) {
    this.#run = run;
    this.#keyOf = keyOf;
    this.#tailRows = tailRows;
    this.#compareRows = compareRows;
    this.#isRetired = isRetired;
    this.#hiddenKeys = hiddenKeys;
    this.#visible = $derived.by(() => this.#visibleRun());
    this.#tail = $derived.by(() => {
      const hidden = this.#hiddenKeys?.();
      const live = this.#tailRows().filter((row) => {
        const key = this.#keyOf(row);
        return !(this.#run.hasKey(key) || hidden?.has(key) === true);
      });
      const composed = this.#withAwaitingHandover(live);

      this.#composedTail =
        this.#compareRows === undefined ? composed : [...composed].sort(this.#compareRows);

      return this.#composedTail;
    });
    this.#tailIndices = $derived.by(() => {
      const compare = this.#compareRows;
      const runLength = this.#visible.rows.length;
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

  #visibleRun(): VisibleRun<TRow> {
    const { rows } = this.#run;
    const hidden = this.#hiddenKeys?.();
    if (hidden === undefined || hidden.size === 0) {
      return { rows, runIndices: null, indexByKey: null };
    }

    const kept = rows.flatMap((row, runIndex) =>
      hidden.has(this.#keyOf(row)) ? [] : [{ row, runIndex }],
    );
    return {
      rows: kept.map(({ row }) => row),
      runIndices: kept.map(({ runIndex }) => runIndex),
      indexByKey: new Map(kept.map(({ row }, index) => [this.#keyOf(row), index])),
    };
  }

  #visibleIndexOfKey(key: RowKey) {
    const { indexByKey } = this.#visible;
    return indexByKey === null ? this.#run.indexOfKey(key) : indexByKey.get(key);
  }

  #insertionPoint(row: TRow, compare: (a: TRow, b: TRow) => number) {
    const { rows } = this.#visible;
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
    return this.#visible.rows.length + this.#tailLength;
  }

  at(index: number): TRow | undefined {
    const offset = this.#tailOffsetBefore(index);
    return this.#tailIndices[offset] === index
      ? this.#tail[offset]
      : this.#visible.rows[index - offset];
  }

  keyAt(index: number): RowKey | undefined {
    const row = this.at(index);
    return row === undefined ? undefined : this.#keyOf(row);
  }

  indexOfKey(key: RowKey): number | undefined {
    const visibleIndex = this.#visibleIndexOfKey(key);
    if (visibleIndex !== undefined) {
      const after = this.#tailIndices.findIndex(
        (tailIndex, offset) => tailIndex - offset > visibleIndex,
      );
      return visibleIndex + (after === -1 ? this.#tailIndices.length : after);
    }

    const tailOffset = this.#tail.findIndex((row) => this.#keyOf(row) === key);
    return tailOffset === -1 ? undefined : this.#tailIndices[tailOffset];
  }

  isTailIndex(index: number) {
    return this.#tailIndices.includes(index);
  }

  hiddenBeyond(edge: RunEdge) {
    const { runIndices } = this.#visible;
    if (runIndices === null) return 0;

    const [first] = runIndices;
    const last = runIndices.at(-1);
    if (first === undefined || last === undefined) return this.#run.length;

    return edge === "start" ? first : this.#run.length - 1 - last;
  }

  runRange(range: VisibleRange | null): VisibleRange | null {
    const { rows, runIndices } = this.#visible;
    if (range === null || runIndices === null || rows.length === 0) return range;

    const toVisible = (index: number) => index - this.#tailOffsetBefore(index);
    const first = Math.min(Math.max(0, toVisible(range.startIndex)), rows.length - 1);
    const last = Math.min(Math.max(0, toVisible(range.endIndex)), rows.length - 1);
    const nextVisible = runIndices[Math.max(first, last) + 1];
    return {
      startIndex: runIndices[first] ?? first,
      endIndex: nextVisible === undefined ? this.#run.length - 1 : nextVisible - 1,
    };
  }
}
