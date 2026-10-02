import type { RunesVirtualizer } from "@reintersect/virtual-svelte";
import type { CompositeRows } from "./composite.svelte";
import type { RowKey, RowSpan } from "./types";

export interface RowSpansOptions<TRow> {
  virtualizer: Pick<RunesVirtualizer<HTMLElement, HTMLElement>, "items" | "startOfIndex">;
  rows: Pick<CompositeRows<TRow>, "at" | "indexOfKey" | "length">;
  estimateSize: (index: number) => number;
  groupEndKey?: ((row: TRow) => RowKey | undefined) | undefined;
}

export class RowSpans<TRow> {
  readonly #options: RowSpansOptions<TRow>;

  constructor(options: RowSpansOptions<TRow>) {
    this.#options = options;
  }

  sizeOfIndex = (index: number) => {
    const { virtualizer, estimateSize } = this.#options;
    const measured = virtualizer.items.find((item) => item.index === index);
    if (measured !== undefined) return measured.size;

    const start = virtualizer.startOfIndex(index);
    const next = virtualizer.startOfIndex(index + 1);
    if (start === null || next === null) return estimateSize(index);

    return next - start;
  };

  spanOf(key: RowKey): RowSpan | undefined {
    const { virtualizer, rows } = this.#options;
    const startIndex = rows.indexOfKey(key);
    if (startIndex === undefined) return undefined;

    const endIndex = this.#groupEndIndex(startIndex);
    const start = virtualizer.startOfIndex(startIndex);
    const last = virtualizer.startOfIndex(endIndex);
    if (start === null || last === null) return undefined;

    const end = last + this.sizeOfIndex(endIndex);
    return { startIndex, endIndex, start, end, size: end - start };
  }

  #groupEndIndex(startIndex: number) {
    const { rows, groupEndKey } = this.#options;
    const head = rows.at(startIndex);
    const endKey = head === undefined ? undefined : groupEndKey?.(head);
    if (endKey === undefined) return startIndex;

    return Math.max(startIndex, rows.indexOfKey(endKey) ?? rows.length - 1);
  }
}
