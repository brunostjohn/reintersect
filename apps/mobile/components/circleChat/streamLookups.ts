import type { ResultType } from "@reintersect/database/zero";
import type { ChatView } from "@/hooks/chat/types";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { OPEN_TIMEOUT_MS } from "@/hooks/chat/chatPages";

export interface StreamLookupSnapshot<TRow> {
  readonly rows: ReadonlyMap<string, TRow>;
  readonly resolved: ReadonlySet<string>;
}

interface Slot<TRow> {
  view: ChatView<TRow | undefined> | null;
  unsubscribe: () => void;
  row: TRow | undefined;
  resultType: ResultType;
  readonly openedAt: number;
}

interface StreamLookupsOptions<TRow> {
  readonly open: (key: string) => ChatView<TRow | undefined>;
  readonly now: () => number;
}

const isPending = <TRow>(slot: Slot<TRow>, now: number) =>
  slot.row === undefined && slot.resultType === "unknown" && now - slot.openedAt < OPEN_TIMEOUT_MS;

const sameRows = <TRow>(a: ReadonlyMap<string, TRow>, b: ReadonlyMap<string, TRow>) =>
  a.size === b.size && [...a].every(([key, row]) => b.get(key) === row);

const sameKeys = (a: ReadonlySet<string>, b: ReadonlySet<string>) =>
  a.size === b.size && [...a].every((key) => b.has(key));

export class StreamLookups<TRow> {
  readonly #options: StreamLookupsOptions<TRow>;
  readonly #slots = new Map<string, Slot<TRow>>();
  readonly #listeners = new Set<() => void>();
  #snapshot: StreamLookupSnapshot<TRow> = { rows: new Map(), resolved: new Set() };
  #timer: ReturnType<typeof setTimeout> | null = null;
  #syncing = false;

  constructor(options: StreamLookupsOptions<TRow>) {
    this.#options = options;
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly getSnapshot = () => this.#snapshot;

  sync(keys: ReadonlyArray<string>) {
    const wanted = new Set(keys);

    this.#syncing = true;
    for (const key of [...this.#slots.keys()]) if (!wanted.has(key)) this.#close(key);
    for (const key of wanted) if (!this.#slots.has(key)) this.#open(key);
    this.#syncing = false;
    this.#publish();
  }

  closeAll() {
    for (const key of [...this.#slots.keys()]) this.#close(key);
    this.#publish();
  }

  #open(key: string) {
    const slot: Slot<TRow> = {
      view: null,
      unsubscribe: () => {},
      row: undefined,
      resultType: "unknown",
      openedAt: this.#options.now(),
    };
    this.#slots.set(key, slot);

    const view = this.#options.open(key);
    slot.view = view;
    slot.unsubscribe = view.addListener((row, resultType) => {
      if (this.#slots.get(key) !== slot) return;

      slot.row = row;
      slot.resultType = resultType;
      if (!this.#syncing) this.#publish();
    });
  }

  #close(key: string) {
    const slot = this.#slots.get(key);
    if (slot === undefined) return;

    this.#slots.delete(key);
    slot.unsubscribe();
    slot.view?.destroy();
    slot.view = null;
  }

  #publish() {
    const now = this.#options.now();
    const slots = [...this.#slots];
    const rows = new Map(
      slots.flatMap(([key, { row }]) => (row === undefined ? [] : [[key, row] as const])),
    );
    const pending = slots.filter(([, slot]) => isPending(slot, now));
    const resolved = new Set(slots.flatMap(([key, slot]) => (isPending(slot, now) ? [] : [key])));
    const current = this.#snapshot;
    const unchangedRows = sameRows(rows, current.rows);
    const unchangedResolved = sameKeys(resolved, current.resolved);

    this.#schedule(pending.map(([, { openedAt }]) => openedAt + OPEN_TIMEOUT_MS - now));
    if (unchangedRows && unchangedResolved) return;

    this.#snapshot = {
      rows: unchangedRows ? current.rows : rows,
      resolved: unchangedResolved ? current.resolved : resolved,
    };
    for (const listener of this.#listeners) listener();
  }

  #schedule(delays: ReadonlyArray<number>) {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    if (delays.length === 0) return;

    this.#timer = setTimeout(
      () => {
        this.#timer = null;
        this.#publish();
      },
      Math.max(0, Math.min(...delays)),
    );
  }
}

interface StreamLookupOptions<TRow> extends Pick<StreamLookupsOptions<TRow>, "open"> {
  readonly scope: string;
  readonly keys: ReadonlyArray<string>;
}

export const useStreamLookups = <TRow>({ scope, keys, open }: StreamLookupOptions<TRow>) => {
  const create = () => ({ scope, lookups: new StreamLookups<TRow>({ open, now: Date.now }) });
  const [held, setHeld] = useState(create);
  if (held.scope !== scope) setHeld(create());

  const { lookups } = held;

  useLayoutEffect(() => {
    lookups.sync(keys);
  }, [lookups, keys]);

  useLayoutEffect(() => () => lookups.closeAll(), [lookups]);

  return useSyncExternalStore(lookups.subscribe, lookups.getSnapshot, lookups.getSnapshot);
};

export const resolvesAll = (resolved: ReadonlySet<string>, keys: ReadonlyArray<string>) =>
  keys.every((key) => resolved.has(key));
