import type { ChatRow } from "$lib/components/circleChat/types";
import { Array } from "effect";
import { untrack } from "svelte";

type ToChatRow<TEntry, TContext, TRow> = (entry: TEntry, context: TContext) => TRow;

class ChatRowView<TEntry, TContext, TRow> {
  readonly #row: TRow;

  constructor(entry: TEntry, toRow: ToChatRow<TEntry, TContext, TRow>, context: () => TContext) {
    this.#row = $derived(toRow(entry, context()));
  }

  get row() {
    return this.#row;
  }
}

interface ChatRowViewsOptions<TEntry, TContext, TRow> {
  readonly entries: () => ReadonlyArray<TEntry>;
  readonly context: () => TContext;
  readonly toRow: ToChatRow<TEntry, TContext, TRow>;
}

export class ChatRowViews<TEntry extends object, TContext, TRow extends ChatRow | null> {
  readonly #context: () => TContext;
  readonly #toRow: ToChatRow<TEntry, TContext, TRow>;
  readonly #cache = new WeakMap<TEntry, ChatRowView<TEntry, TContext, TRow>>();
  readonly #views: ReadonlyMap<TEntry, ChatRowView<TEntry, TContext, TRow>>;

  constructor({ entries, context, toRow }: ChatRowViewsOptions<TEntry, TContext, TRow>) {
    this.#context = context;
    this.#toRow = toRow;
    this.#views = $derived(
      new Map(Array.map(entries(), (entry) => [entry, this.#viewOf(entry)] as const)),
    );
  }

  #viewOf(entry: TEntry) {
    const cached = this.#cache.get(entry);
    if (cached !== undefined) return cached;

    const view = new ChatRowView(entry, this.#toRow, this.#context);
    this.#cache.set(entry, view);

    return view;
  }

  rowOf = (entry: TEntry) => {
    const view = untrack(() => this.#views).get(entry);

    return view === undefined ? this.#toRow(entry, this.#context()) : view.row;
  };
}
