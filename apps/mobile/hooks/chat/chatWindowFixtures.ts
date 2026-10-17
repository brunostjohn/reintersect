import type { ResultType } from "@reintersect/database/zero";
import type { ChatPageArgs, ChatView, ChatViewSource } from "./types";

export interface FakeRow {
  id: string;
  author: string;
}

export interface FakeCursor {
  id: string;
}

interface Refreshable {
  refresh(): void;
}

export const FAKE_PAGE = 4;

export const idOf = (index: number) => String(index).padStart(3, "0");

export const history = (count: number, from = 1): FakeRow[] =>
  Array.from({ length: count }, (_, index) => ({ id: idOf(from + index), author: "them" }));

export const ids = (rows: readonly FakeRow[]) => rows.map(({ id }) => id);

export const isGapless = (rows: readonly FakeRow[]) =>
  rows.every((row, index) => {
    const previous = rows[index - 1];
    return previous === undefined || Number(row.id) === Number(previous.id) + 1;
  });

export const fakeKeyOf = (row: FakeRow) => row.id;

export const fakeCursorOf = (row: FakeRow): FakeCursor => ({ id: row.id });

const byId = (a: FakeRow, b: FakeRow) => a.id.localeCompare(b.id);

const includes = (row: FakeRow, start: FakeCursor, inclusive: boolean | undefined) => ({
  after: inclusive ? row.id >= start.id : row.id > start.id,
  before: inclusive ? row.id <= start.id : row.id < start.id,
});

const select = (
  rows: readonly FakeRow[],
  { dir, limit, start, inclusive }: ChatPageArgs<FakeCursor>,
) => {
  if (dir === "forward") {
    return rows
      .filter((row) => start === null || includes(row, start, inclusive).after)
      .slice(0, limit);
  }

  return [...rows]
    .reverse()
    .filter((row) => start === null || includes(row, start, inclusive).before)
    .slice(0, limit);
};

const sameData = (a: unknown, b: unknown) =>
  a === b ||
  (Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((item, index) => item === b[index]));

export class FakeBackend implements ChatViewSource<FakeRow, FakeCursor> {
  rows: FakeRow[];
  cached: FakeRow[] | null = null;
  resultType: ResultType = "complete";
  readonly live = new Set<Refreshable>();
  readonly pages: ChatPageArgs<FakeCursor>[] = [];
  readonly singles: string[] = [];

  constructor(rows: FakeRow[]) {
    this.rows = rows;
  }

  page(args: ChatPageArgs<FakeCursor>) {
    this.pages.push(args);
    return this.#view(() => select(this.#seen(), args));
  }

  single(key: string) {
    this.singles.push(key);
    return this.#view(() => this.#seen().find((row) => row.id === key));
  }

  insert(...rows: FakeRow[]) {
    this.rows = [...this.rows, ...rows].sort(byId);
    if (this.cached !== null) this.cached = [...this.cached, ...rows].sort(byId);
    this.#refresh();
  }

  restamp() {
    this.rows = this.rows.map((row) => ({ ...row }));
    this.#refresh();
  }

  settle(resultType: ResultType) {
    this.resultType = resultType;
    if (resultType === "complete") this.cached = null;
    this.#refresh();
  }

  #seen() {
    return this.resultType === "unknown" && this.cached !== null ? this.cached : this.rows;
  }

  #refresh() {
    for (const view of this.live) view.refresh();
  }

  #view<TData>(compute: () => TData): ChatView<TData> {
    const listeners = new Set<(data: TData, resultType: ResultType) => void>();
    const state = { data: compute() };
    const view: Refreshable = {
      refresh: () => {
        const next = compute();
        if (!sameData(next, state.data)) state.data = next;
        for (const listener of listeners) listener(state.data, this.resultType);
      },
    };
    this.live.add(view);

    return {
      addListener: (listener) => {
        listeners.add(listener);
        listener(state.data, this.resultType);
        return () => {
          listeners.delete(listener);
        };
      },
      destroy: () => {
        this.live.delete(view);
      },
    };
  }
}
