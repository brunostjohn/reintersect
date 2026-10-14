import type { GetSingleQuery, RowRefreshOptions } from "./props";
import type { RowRun } from "./run.svelte";
import type { RowKey } from "./types";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { getContext, setContext } from "svelte";

const ROW_SYNC_CONTEXT_KEY = "zero-virtual-row-sync";

export const REFRESH_RESOLVE_TIMEOUT_MS = 10_000;

export const REFRESH_LINGER_MS = 3000;

export interface RowSyncApi<TRow> {
  readonly rows: readonly TRow[];
  remove(keys: readonly RowKey[]): void;
  refresh(key: RowKey, options?: RowRefreshOptions): void;
}

export interface RowSyncOptions<TRow> {
  run: RowRun<TRow>;
  keyOf: (row: TRow) => RowKey;
  getSingleQuery: () => GetSingleQuery<TRow>;
  compareRows: () => ((a: TRow, b: TRow) => number) | undefined;
  targetPending: () => boolean;
  clampedMutate: (mutate: () => void) => void;
  settled: () => void;
}

interface RefreshTask {
  key: RowKey;
  allowInsert: boolean;
  cancelled: boolean;
  lingerTimer?: ReturnType<typeof setTimeout>;
}

export class RowSync<TRow> implements RowSyncApi<TRow> {
  readonly #options: RowSyncOptions<TRow>;
  readonly #queue: RefreshTask[] = [];
  #task = $state<RefreshTask | null>(null);

  constructor(options: RowSyncOptions<TRow>) {
    this.#options = options;

    const built = $derived.by(() => {
      const task = this.#task;
      if (task === null) return null;

      return options.getSingleQuery()({ id: String(task.key) });
    });
    const query = useZeroQuery(
      () => (built === null || built.options?.enabled === false ? undefined : built.query),
      () => (built?.options?.ttl === undefined ? {} : { ttl: built.options.ttl }),
    );

    $effect(() => {
      const task = this.#task;
      if (task === null || built === null) return;
      if (query.stale || options.targetPending()) return;

      const row = (query.current ?? null) as TRow | null;
      if (query.details?.type === "error") {
        queueMicrotask(() => this.#finish(task));
        return;
      }
      if (query.details?.type !== "complete") {
        if (row !== null) queueMicrotask(() => this.#absorbFresh(task, row));
        return;
      }

      queueMicrotask(() => this.#complete(task, row));
    });

    $effect(() => {
      const task = this.#task;
      if (task === null) return;

      const timer = setTimeout(() => this.#finish(task), REFRESH_RESOLVE_TIMEOUT_MS);
      return () => {
        clearTimeout(timer);
        if (task.lingerTimer !== undefined) clearTimeout(task.lingerTimer);
      };
    });
  }

  get rows() {
    return this.#options.run.rows;
  }

  remove(keys: readonly RowKey[]) {
    const keySet = new Set(keys);
    if (this.#task !== null && keySet.has(this.#task.key)) this.#task.cancelled = true;
    for (const task of this.#queue) {
      if (keySet.has(task.key)) task.cancelled = true;
    }

    const { run } = this.#options;
    if (!keys.some((key) => run.hasKey(key))) return;

    this.#options.clampedMutate(() => run.removeKeys(keySet));
  }

  refresh(key: RowKey, options?: RowRefreshOptions) {
    const allowInsert = options?.allowInsert ?? false;
    const active = this.#task !== null && this.#task.key === key && !this.#task.cancelled;
    const existing = active
      ? this.#task
      : this.#queue.find((queued) => queued.key === key && !queued.cancelled);
    if (existing != null) {
      existing.allowInsert ||= allowInsert;
      return;
    }

    const task: RefreshTask = { key, allowInsert, cancelled: false };
    if (this.#task === null) this.#task = task;
    else this.#queue.push(task);
  }

  #absorbFresh(task: RefreshTask, row: TRow) {
    if (this.#task !== task || task.cancelled) return;
    if (this.#options.targetPending()) return;

    const { run, keyOf } = this.#options;
    const key = keyOf(row);
    if (run.hasKey(key)) run.absorb(new Map([[key, row]]));
  }

  #complete(task: RefreshTask, row: TRow | null) {
    if (this.#task !== task) return;
    if (task.cancelled) {
      this.#finish(task);
      return;
    }

    if (this.#options.targetPending()) return;

    if (row === null) {
      this.#removeSettled(task.key);
      this.#finish(task);
      return;
    }

    this.#applyPresent(task, row);
    task.lingerTimer ??= setTimeout(() => this.#finish(task), REFRESH_LINGER_MS);
  }

  #finish(task: RefreshTask) {
    if (this.#task !== task) return;

    if (task.lingerTimer !== undefined) clearTimeout(task.lingerTimer);
    this.#task = this.#queue.shift() ?? null;
    this.#options.settled();
  }

  #removeSettled(key: RowKey) {
    const { run } = this.#options;
    if (!run.hasKey(key)) return;

    this.#options.clampedMutate(() => run.removeKeys(new Set([key])));
  }

  #applyPresent(task: RefreshTask, row: TRow) {
    const { run, keyOf } = this.#options;
    const key = keyOf(row);
    if (run.hasKey(key)) {
      run.absorb(new Map([[key, row]]));
      return;
    }
    if (!task.allowInsert) return;

    const compare = this.#options.compareRows();
    if (compare === undefined) return;
    if (run.length === 0 && !(run.provenStart && run.provenEnd)) return;

    const index = this.#insertionIndex(row, compare);
    if (index === 0 && run.length > 0 && !run.provenStart) return;
    if (index === run.length && run.length > 0 && !run.provenEnd) return;

    this.#options.clampedMutate(() => run.insertAt(index, row));
  }

  #insertionIndex(row: TRow, compare: (a: TRow, b: TRow) => number) {
    const { run } = this.#options;
    const at = run.rows.findIndex((existing) => compare(row, existing) < 0);
    return at === -1 ? run.length : at;
  }
}

export const provideRowSync = <TRow>(rowSync: RowSyncApi<TRow>) => {
  setContext(ROW_SYNC_CONTEXT_KEY, rowSync);
  return rowSync;
};

export const useRowSync = <TRow>() =>
  getContext<RowSyncApi<TRow> | undefined>(ROW_SYNC_CONTEXT_KEY);
