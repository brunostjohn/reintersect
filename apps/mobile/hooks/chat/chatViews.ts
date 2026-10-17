import type { ResultType } from "@reintersect/database/zero";
import type { ChatPageArgs, ChatPageState, ChatView, ChatViewSource } from "./types";

export const ERROR_RETRY_MS = 5000;

const NO_ROWS: readonly never[] = [];

interface Slot<TData> {
  open: () => ChatView<TData>;
  view: ChatView<TData> | null;
  unsubscribe: () => void;
  data: TData | undefined;
  resultType: ResultType;
  openedAt: number;
  retry: ReturnType<typeof setTimeout> | null;
  reviving: boolean;
}

interface AttachOptions<TData> {
  slots: Map<string, Slot<TData>>;
  id: string;
  open: () => ChatView<TData>;
}

interface ListenOptions<TData> {
  slots: Map<string, Slot<TData>>;
  id: string;
  slot: Slot<TData>;
}

interface RecordOptions<TData> extends ListenOptions<TData> {
  data: TData;
  resultType: ResultType;
}

const erroredIds = <TData>(slots: ReadonlyMap<string, Slot<TData>>) =>
  [...slots].flatMap(([id, slot]) => (slot.resultType === "error" ? [id] : []));

const release = <TData>(slot: Slot<TData>) => {
  if (slot.retry !== null) clearTimeout(slot.retry);
  slot.retry = null;
  slot.unsubscribe();
  slot.unsubscribe = () => {};
  slot.view?.destroy();
  slot.view = null;
};

interface ChatViewsOptions<TRow, TCursor> {
  source: ChatViewSource<TRow, TCursor>;
  onChange: () => void;
  now: () => number;
}

export class ChatViews<TRow, TCursor> {
  readonly #options: ChatViewsOptions<TRow, TCursor>;
  readonly #pages = new Map<string, Slot<readonly TRow[]>>();
  readonly #singles = new Map<string, Slot<TRow | undefined>>();
  #revision = 0;

  constructor(options: ChatViewsOptions<TRow, TCursor>) {
    this.#options = options;
  }

  get revision() {
    return this.#revision;
  }

  openPage(id: string, args: ChatPageArgs<TCursor>) {
    if (this.#pages.has(id)) return;

    this.#attach({ slots: this.#pages, id, open: () => this.#options.source.page(args) });
  }

  openSingle(id: string, key: string) {
    if (this.#singles.has(id)) return;

    this.#attach({ slots: this.#singles, id, open: () => this.#options.source.single(key) });
  }

  page(id: string): ChatPageState<TRow> | undefined {
    const slot = this.#pages.get(id);
    if (slot === undefined) return undefined;

    return {
      rows: slot.data ?? NO_ROWS,
      resultType: slot.resultType,
      openedAt: slot.openedAt,
      frozen: slot.view === null || slot.reviving,
    };
  }

  single(id: string) {
    const slot = this.#singles.get(id);
    if (slot === undefined) return undefined;

    return { row: slot.data, resultType: slot.resultType, openedAt: slot.openedAt };
  }

  freeze(id: string) {
    const slot = this.#pages.get(id);
    if (slot === undefined || slot.view === null || slot.resultType !== "complete") return;

    release(slot);
    this.#revision += 1;
  }

  revive(id: string) {
    const slot = this.#pages.get(id);
    if (slot === undefined || slot.view !== null) return;

    slot.reviving = true;
    this.#revision += 1;
    this.#listen({ slots: this.#pages, id, slot });
  }

  close(id: string) {
    this.#detach(this.#pages, id);
    this.#detach(this.#singles, id);
  }

  closeAll() {
    for (const id of [...this.#pages.keys(), ...this.#singles.keys()]) this.close(id);
  }

  retryErrored() {
    for (const id of erroredIds(this.#pages)) this.#reopen(this.#pages, id);
    for (const id of erroredIds(this.#singles)) this.#reopen(this.#singles, id);
  }

  #attach<TData>({ slots, id, open }: AttachOptions<TData>) {
    const slot: Slot<TData> = {
      open,
      view: null,
      unsubscribe: () => {},
      data: undefined,
      resultType: "unknown",
      openedAt: this.#options.now(),
      retry: null,
      reviving: false,
    };
    slots.set(id, slot);
    this.#listen({ slots, id, slot });
  }

  #listen<TData>({ slots, id, slot }: ListenOptions<TData>) {
    const view = slot.open();
    slot.view = view;
    slot.unsubscribe = view.addListener((data, resultType) =>
      this.#record({ slots, id, slot, data, resultType }),
    );
  }

  #record<TData>({ slots, id, slot, data, resultType }: RecordOptions<TData>) {
    if (slots.get(id) !== slot || slot.view === null) return;
    if (slot.reviving && resultType === "unknown") return;
    if (slot.data === data && slot.resultType === resultType && !slot.reviving) return;

    slot.reviving = false;
    slot.data = data;
    slot.resultType = resultType;
    this.#revision += 1;
    if (resultType === "error" && slot.retry === null) {
      slot.retry = setTimeout(() => this.#reopen(slots, id), ERROR_RETRY_MS);
    }
    this.#options.onChange();
  }

  #reopen<TData>(slots: Map<string, Slot<TData>>, id: string) {
    const slot = slots.get(id);
    if (slot === undefined) return;

    this.#detach(slots, id);
    this.#attach({ slots, id, open: slot.open });
  }

  #detach<TData>(slots: Map<string, Slot<TData>>, id: string) {
    const slot = slots.get(id);
    if (slot === undefined) return;

    slots.delete(id);
    release(slot);
  }
}
