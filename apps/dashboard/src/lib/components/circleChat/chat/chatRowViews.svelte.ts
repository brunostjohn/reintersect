import type { ChatRow } from "$lib/components/circleChat/types";
import { Array } from "effect";
import { untrack } from "svelte";

type ToChatRow<TEntry, TContext, TRow> = (entry: TEntry, context: TContext) => TRow;

type DecorateChatRow<TEntry, TRow> = (row: TRow, entry: TEntry) => TRow;

interface ChatRowViewOptions<TEntry, TContext, TRow> {
  readonly entry: TEntry;
  readonly toRow: ToChatRow<TEntry, TContext, TRow>;
  readonly decorate: DecorateChatRow<TEntry, TRow>;
  readonly context: () => TContext;
}

class ChatRowView<TEntry, TContext, TRow> {
  readonly #base: TRow;
  readonly #row: TRow;

  constructor({ entry, toRow, decorate, context }: ChatRowViewOptions<TEntry, TContext, TRow>) {
    this.#base = $derived(toRow(entry, context()));
    this.#row = $derived(decorate(this.#base, entry));
  }

  get row() {
    return this.#row;
  }
}

interface ChatRowViewsOptions<TEntry, TContext, TRow> {
  readonly entries: () => ReadonlyArray<TEntry>;
  readonly context: () => TContext;
  readonly toRow: ToChatRow<TEntry, TContext, TRow>;
  readonly decorate?: DecorateChatRow<TEntry, TRow>;
}

const undecorated = <TRow>(row: TRow) => row;

export class ChatRowViews<TEntry extends object, TContext, TRow extends ChatRow | null> {
  readonly #context: () => TContext;
  readonly #toRow: ToChatRow<TEntry, TContext, TRow>;
  readonly #decorate: DecorateChatRow<TEntry, TRow>;
  readonly #cache = new WeakMap<TEntry, ChatRowView<TEntry, TContext, TRow>>();
  readonly #views: ReadonlyMap<TEntry, ChatRowView<TEntry, TContext, TRow>>;

  constructor({
    entries,
    context,
    toRow,
    decorate = undecorated,
  }: ChatRowViewsOptions<TEntry, TContext, TRow>) {
    this.#context = context;
    this.#toRow = toRow;
    this.#decorate = decorate;
    this.#views = $derived(
      new Map(Array.map(entries(), (entry) => [entry, this.#viewOf(entry)] as const)),
    );
  }

  #viewOf(entry: TEntry) {
    const cached = this.#cache.get(entry);
    if (cached !== undefined) return cached;

    const view = new ChatRowView({
      entry,
      toRow: this.#toRow,
      decorate: this.#decorate,
      context: this.#context,
    });
    this.#cache.set(entry, view);

    return view;
  }

  rowOf = (entry: TEntry) => {
    const view = untrack(() => this.#views).get(entry);

    return view === undefined
      ? this.#decorate(this.#toRow(entry, this.#context()), entry)
      : view.row;
  };
}
