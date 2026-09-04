import type { RowRun } from "./run.svelte";
import type { RowKey } from "./types";

const TAIL_SIGNATURE_SEPARATOR = "\0";

export interface CompositeRowsOptions<TRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  tailRows: () => readonly TRow[];
}

export class CompositeRows<TRow> {
  readonly #run: RowRun<TRow>;
  readonly #keyOf: (row: TRow) => RowKey;
  readonly #tailRows: () => readonly TRow[];
  #composedTail: readonly TRow[] = [];
  readonly #tail: readonly TRow[];
  readonly #tailLength: number;
  readonly #tailSignature: string;

  constructor({ run, keyOf, tailRows }: CompositeRowsOptions<TRow>) {
    this.#run = run;
    this.#keyOf = keyOf;
    this.#tailRows = tailRows;
    this.#tail = $derived.by(() => {
      const live = this.#tailRows().filter((row) => !this.#run.hasKey(this.#keyOf(row)));
      const liveKeys = new Set(live.map((row) => this.#keyOf(row)));
      const composedKeys = new Set(this.#composedTail.map((row) => this.#keyOf(row)));

      const handingOver = live.every((row) => composedKeys.has(this.#keyOf(row)));
      const awaitingHandover = handingOver
        ? this.#composedTail.filter(
            (row) => !(liveKeys.has(this.#keyOf(row)) || this.#run.hasKey(this.#keyOf(row))),
          )
        : [];

      this.#composedTail = awaitingHandover.length === 0 ? live : [...awaitingHandover, ...live];

      return this.#composedTail;
    });
    this.#tailLength = $derived(this.#tail.length);
    this.#tailSignature = $derived(
      this.#tail.map((row) => String(this.#keyOf(row))).join(TAIL_SIGNATURE_SEPARATOR),
    );
  }

  get runRows() {
    return this.#run.rows;
  }

  get tail() {
    return this.#tail;
  }

  get tailSignature() {
    return this.#tailSignature;
  }

  get length() {
    return this.#run.length + this.#tailLength;
  }

  at(index: number): TRow | undefined {
    const runLength = this.#run.length;
    return index < runLength ? this.#run.rows[index] : this.#tail[index - runLength];
  }

  keyAt(index: number): RowKey | undefined {
    const row = this.at(index);
    return row === undefined ? undefined : this.#keyOf(row);
  }

  indexOfKey(key: RowKey): number | undefined {
    const runIndex = this.#run.indexOfKey(key);
    if (runIndex !== undefined) return runIndex;

    const tailIndex = this.#tail.findIndex((row) => this.#keyOf(row) === key);
    return tailIndex === -1 ? undefined : this.#run.length + tailIndex;
  }

  isTailIndex(index: number) {
    return index >= this.#run.length;
  }
}
