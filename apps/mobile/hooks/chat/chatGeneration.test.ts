/// <reference types="jest" />

import type { FakeCursor, FakeRow } from "./chatWindowFixtures";
import type { ChatPivot } from "./types";
import { ChatGeneration } from "./chatGeneration";
import { seedArgs } from "./chatPages";
import { ChatViews } from "./chatViews";
import {
  FAKE_PAGE,
  FakeBackend,
  fakeCursorOf,
  fakeKeyOf,
  history,
  idOf,
  ids,
  isGapless,
} from "./chatWindowFixtures";

const SEED = "s";

const generationOf = (backend: FakeBackend, pivot: ChatPivot<FakeCursor>) => {
  const views = new ChatViews<FakeRow, FakeCursor>({
    source: backend,
    onChange: () => {},
    now: () => 0,
  });
  if (pivot.kind === "head") views.openPage(SEED, seedArgs(FAKE_PAGE));

  const generation = new ChatGeneration({
    id: 1,
    pivot,
    views,
    limit: FAKE_PAGE,
    keyOf: fakeKeyOf,
    cursorOf: fakeCursorOf,
  });

  return { views, generation };
};

const openAtBottom = (backend: FakeBackend) =>
  generationOf(backend, { kind: "head", viewId: SEED }).generation;

const arrive = (
  backend: FakeBackend,
  generation: ChatGeneration<FakeRow, FakeCursor>,
  from: number,
  count: number,
) => {
  for (const row of history(count, from)) {
    backend.insert(row);
    generation.reconcile();
  }
};

describe("head generation", () => {
  it("adopts the seed as its head so a bottom open issues exactly one page query", () => {
    const backend = new FakeBackend(history(10));
    const generation = openAtBottom(backend);

    expect(backend.pages).toEqual([{ dir: "backward", limit: FAKE_PAGE, start: null }]);
    expect(ids(generation.rows())).toEqual(["007", "008", "009", "010"]);
    expect(generation).toMatchObject({ startProven: false, endProven: true });
  });

  it("proves the start only once a short head is confirmed", () => {
    const backend = new FakeBackend(history(2));
    backend.resultType = "unknown";
    const generation = openAtBottom(backend);

    expect(generation.startProven).toBe(false);

    backend.settle("complete");

    expect(generation.startProven).toBe(true);
  });

  it("slides the head as rows arrive before any older page exists", () => {
    const backend = new FakeBackend(history(10));
    const generation = openAtBottom(backend);

    arrive(backend, generation, 11, 2);

    expect(ids(generation.rows())).toEqual(["009", "010", "011", "012"]);
    expect(backend.pages).toHaveLength(1);
  });

  it("pins the boundary inclusively on the first older page", () => {
    const backend = new FakeBackend(history(30));
    const generation = openAtBottom(backend);

    generation.grow("older");

    expect(backend.pages.at(-1)).toEqual({
      dir: "backward",
      limit: FAKE_PAGE,
      start: { id: "027" },
      inclusive: true,
    });
    expect(ids(generation.rows())).toEqual(["024", "025", "026", "027", "028", "029", "030"]);
  });

  it.each([1, 3, 4, 9, 13])("leaves no gap after %i arrivals with older pages open", (count) => {
    const backend = new FakeBackend(history(30));
    const generation = openAtBottom(backend);
    generation.grow("older");
    generation.grow("older");

    arrive(backend, generation, 31, count);
    const rows = generation.rows();

    expect(isGapless(rows)).toBe(true);
    expect(rows[0]?.id).toBe("020");
    expect(rows.at(-1)?.id).toBe(idOf(30 + count));
    expect(generation.endProven).toBe(true);
  });

  it("bridges a burst that lands between two reconciles", () => {
    const backend = new FakeBackend(history(30));
    const generation = openAtBottom(backend);
    generation.grow("older");

    backend.insert(...history(11, 31));
    generation.reconcile();

    expect(isGapless(generation.rows())).toBe(true);
    expect(ids(generation.rows()).at(-1)).toBe("041");
  });
});

describe("cache-first chaining", () => {
  it("re-anchors a page chained from a stale cache so no row goes missing", () => {
    const backend = new FakeBackend(history(30));
    backend.cached = history(30).filter(({ id }) => id !== "018");
    backend.resultType = "unknown";
    const generation = openAtBottom(backend);
    for (const _ of [1, 2, 3, 4]) generation.grow("older");

    expect(ids(generation.rows())[0]).toBe("011");

    backend.settle("complete");
    generation.reconcile();
    const rows = generation.rows();

    expect(isGapless(rows)).toBe(true);
    expect(ids(rows)).toContain("015");
    expect(ids(rows)).toContain("018");
  });

  it("keeps a stale page's rows until its re-anchored page has rows", () => {
    const backend = new FakeBackend(history(30));
    backend.cached = history(30).filter(({ id }) => id !== "018");
    backend.resultType = "unknown";
    const generation = openAtBottom(backend);
    for (const _ of [1, 2, 3, 4]) generation.grow("older");
    backend.settle("complete");
    backend.cached = [];
    backend.resultType = "unknown";

    generation.reconcile();

    expect(ids(generation.rows())).toContain("011");

    backend.settle("complete");
    generation.reconcile();
    const rows = generation.rows();

    expect(isGapless(rows)).toBe(true);
    expect(ids(rows)).toContain("015");
  });

  it("never chains older history from a short cached page", () => {
    const backend = new FakeBackend(history(30));
    backend.cached = history(2, 29);
    backend.resultType = "unknown";
    const generation = openAtBottom(backend);

    expect(generation.grow("older")).toBe(false);
    expect(generation.startProven).toBe(false);
  });
});

describe("pivot generations", () => {
  it("opens around a read cursor with an inclusive older page and a newer page", () => {
    const backend = new FakeBackend(history(20));
    const { generation } = generationOf(backend, { kind: "cursor", cursor: { id: "005" } });

    expect(backend.pages).toEqual([
      { dir: "backward", limit: FAKE_PAGE, start: { id: "005" }, inclusive: true },
      { dir: "forward", limit: FAKE_PAGE, start: { id: "005" } },
    ]);
    expect(ids(generation.rows())).toEqual([
      "002",
      "003",
      "004",
      "005",
      "006",
      "007",
      "008",
      "009",
    ]);
    expect(generation.usable({ now: 0 })).toBe(true);
  });

  it("is usable from cached rows before the server confirms them", () => {
    const backend = new FakeBackend(history(20));
    backend.resultType = "unknown";
    const { generation } = generationOf(backend, { kind: "cursor", cursor: { id: "005" } });

    expect(generation.usable({ now: 0 })).toBe(true);
    expect(generation.endProven).toBe(false);
  });

  it("waits for a cached newer page to hold the landing row", () => {
    const backend = new FakeBackend(history(20));
    backend.cached = [...history(5), ...history(4, 17)];
    backend.resultType = "unknown";
    const { generation } = generationOf(backend, { kind: "cursor", cursor: { id: "005" } });
    const holdsLanding = (rows: readonly FakeRow[]) => rows.some(({ id }) => id === "006");

    expect(generation.usable({ now: 0 })).toBe(true);
    expect(generation.usable({ now: 0, holdsLanding })).toBe(false);

    backend.settle("complete");

    expect(generation.usable({ now: 0, holdsLanding })).toBe(true);
  });

  it("proves the end only from a confirmed short newer page", () => {
    const backend = new FakeBackend(history(7));
    backend.resultType = "unknown";
    const { generation } = generationOf(backend, { kind: "cursor", cursor: { id: "005" } });

    expect(generation.endProven).toBe(false);

    backend.settle("complete");

    expect(generation.endProven).toBe(true);
  });
});

describe("bounded window", () => {
  const scrolledToTop = () => {
    const backend = new FakeBackend(history(40));
    const { views, generation } = generationOf(backend, { kind: "head", viewId: SEED });
    for (const _ of [1, 2, 3, 4, 5, 6]) generation.grow("older");

    return { backend, views, generation };
  };

  it("freezes pages outside the visible ones and one page either side, keeping their rows", () => {
    const { backend, generation } = scrolledToTop();
    const rowsBefore = ids(generation.rows());

    generation.bound({ range: { firstKey: "014", lastKey: "015" }, trim: false });

    expect(backend.live.size).toBe(3);
    expect(ids(generation.rows())).toEqual(rowsBefore);
  });

  it("revives a frozen page once it is back in range", () => {
    const { backend, generation } = scrolledToTop();
    generation.bound({ range: { firstKey: "014", lastKey: "015" }, trim: false });
    const opened = backend.pages.length;

    generation.bound({ range: { firstKey: "034", lastKey: "035" }, trim: false });

    expect(backend.pages.length).toBe(opened + 2);
    expect(backend.live.size).toBe(3);
  });

  it("trims pages more than two beyond the visible ones without a new generation", () => {
    const { generation } = scrolledToTop();

    generation.bound({ range: { firstKey: "014", lastKey: "015" }, trim: true });
    const rows = generation.rows();

    expect(isGapless(rows)).toBe(true);
    expect(rows[0]?.id).toBe("014");
    expect(rows.at(-1)?.id).toBe("025");
    expect(generation).toMatchObject({ startProven: false, endProven: false });
  });

  it("grows back newer from the trimmed edge and proves the end again", () => {
    const { generation } = scrolledToTop();
    generation.bound({ range: { firstKey: "014", lastKey: "015" }, trim: true });

    for (const _ of [1, 2, 3, 4]) generation.grow("newer");

    expect(isGapless(generation.rows())).toBe(true);
    expect(ids(generation.rows()).at(-1)).toBe("040");
    expect(generation.endProven).toBe(true);
  });
});
