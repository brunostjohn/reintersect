/// <reference types="jest" />

import type { ChatFrameRequest } from "./chatFlushLoop";
import type { FakeCursor, FakeRow } from "./chatWindowFixtures";
import type { ChatLanded, ChatScrollReport, ChatWindowConfig, UnreadRange } from "./types";
import { PENDING_POLL_MS } from "./chatFlushLoop";
import { OPEN_TIMEOUT_MS } from "./chatPages";
import { CHAT_WINDOW_TRIM } from "./chatWindowBounds";
import { FAKE_PAGE, FakeBackend, history, ids, isGapless } from "./chatWindowFixtures";
import { ChatWindowStore } from "./chatWindowStore";

const VIEWER = "me";
const FRAME_MS = 16;
const SEED_PAGE = { dir: "backward", limit: FAKE_PAGE, start: null };
const AT_BOTTOM = { offset: 4200 };

type Store = ChatWindowStore<FakeRow, FakeCursor>;

const stores: Store[] = [];

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  for (const store of stores.splice(0)) store.stop();
  jest.useRealTimers();
});

const frame: ChatFrameRequest = (run) => {
  const handle = setTimeout(run, FRAME_MS);
  return () => clearTimeout(handle);
};

const settle = (ms = FRAME_MS) => {
  jest.advanceTimersByTime(ms);
};

interface OpenOverrides extends Partial<ChatWindowConfig<FakeRow, FakeCursor>> {
  now?: () => number;
}

const open = (backend: FakeBackend, { now, ...overrides }: OpenOverrides = {}) => {
  const landed: ChatLanded[] = [];
  const reached: string[] = [];
  const config: ChatWindowConfig<FakeRow, FakeCursor> = {
    keyOf: (row) => row.id,
    cursorOf: (row) => ({ id: row.id }),
    pageSize: FAKE_PAGE,
    onLanded: (landing) => {
      landed.push(landing);
    },
    onReachedEnd: (row) => {
      reached.push(row.id);
    },
    ...overrides,
  };
  const store = new ChatWindowStore<FakeRow, FakeCursor>({ source: backend, config, now, frame });
  stores.push(store);

  return { store, config, landed, reached };
};

const scrollReport = (store: Store, report: Partial<ChatScrollReport>): ChatScrollReport => ({
  offset: 0,
  contentHeight: 5000,
  viewportHeight: 800,
  user: true,
  version: store.getSnapshot().version,
  ...report,
});

const place = (store: Store) => {
  store.controller.landed(store.getSnapshot().landing?.id ?? -1);
};

const unread = (range: UnreadRange | null | undefined) => ({
  range,
  positionOf: (row: FakeRow) => row.id,
  isOwn: (row: FakeRow) => row.author === VIEWER,
  cursorAt: (position: string) => ({ id: position }),
});

const growToStart = (store: Store) => {
  for (const _ of Array.from({ length: 10 })) {
    store.controller.reportScroll(scrollReport(store, { offset: 0 }));
    settle();
  }
};

const visible = (store: Store, firstKey: string, lastKey: string) => {
  store.controller.reportVisible?.({ firstKey, lastKey });
};

describe("opening", () => {
  it("opens at the live end from a single page query", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    const snapshot = store.getSnapshot();

    expect(backend.pages).toEqual([SEED_PAGE]);
    expect(snapshot.status).toBe("ready");
    expect(ids(snapshot.rows)).toEqual(["007", "008", "009", "010"]);
    expect(snapshot).toMatchObject({ startProven: false, endProven: true, empty: false });
    expect(snapshot.landing).toMatchObject({ target: { kind: "end" }, veiled: true });
    expect(store.controller.isPinned()).toBe(true);
  });

  it("publishes a cached open synchronously, before the first frame", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    const published = jest.fn();
    store.subscribe(published);
    store.start();

    expect(published).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().status).toBe("ready");
  });

  it("renders a cached first page at once and proves nothing until the server confirms", () => {
    const backend = new FakeBackend(history(10));
    backend.resultType = "unknown";
    const { store } = open(backend);
    store.start();
    const cached = store.getSnapshot();

    expect(cached.status).toBe("ready");
    expect(ids(cached.rows)).toEqual(["007", "008", "009", "010"]);
    expect(cached).toMatchObject({
      startProven: false,
      endProven: true,
      loadingStart: true,
      awayFromEnd: false,
    });
    expect(store.controller.isPinned()).toBe(true);
    expect(backend.live.size).toBe(1);

    backend.settle("complete");
    settle();

    expect(backend.live.size).toBe(1);
    expect(store.getSnapshot()).toMatchObject({ startProven: false, loadingStart: false });
  });

  it("proves a short history only once the server confirms it", () => {
    const backend = new FakeBackend(history(2));
    backend.resultType = "unknown";
    const { store } = open(backend);
    store.start();

    expect(store.getSnapshot()).toMatchObject({ startProven: false, empty: false });

    backend.settle("complete");
    settle();

    expect(store.getSnapshot().startProven).toBe(true);
  });

  it("waits on an empty cached first page, because empty needs the server", () => {
    const backend = new FakeBackend([]);
    backend.resultType = "unknown";
    const { store } = open(backend);
    store.start();
    settle();

    expect(store.getSnapshot()).toMatchObject({ status: "opening", empty: false });

    backend.settle("complete");
    settle();

    expect(store.getSnapshot()).toMatchObject({
      status: "ready",
      empty: true,
      startProven: true,
      endProven: true,
    });
  });

  it("opens an empty history and shows rows as they arrive", () => {
    const backend = new FakeBackend([]);
    const { store } = open(backend);
    store.start();
    settle();

    expect(store.getSnapshot()).toMatchObject({ status: "ready", empty: true });

    backend.insert({ id: "001", author: "them" });
    settle();

    expect(ids(store.getSnapshot().rows)).toEqual(["001"]);
    expect(backend.pages).toEqual([SEED_PAGE]);
  });

  it("reports a failed open when nothing is cached", () => {
    const backend = new FakeBackend([]);
    backend.resultType = "error";
    const { store } = open(backend);
    store.start();
    settle();

    expect(store.getSnapshot().status).toBe("error");
  });
});

describe("unread latch", () => {
  it("never waits for the unread range when the first page is cached", () => {
    const backend = new FakeBackend(history(10));
    backend.resultType = "unknown";
    const { store } = open(backend, { unread: unread(undefined) });
    store.start();

    expect(store.getSnapshot()).toMatchObject({
      status: "ready",
      landing: { target: { kind: "end" } },
    });
  });

  it("holds a cold, rowless open for the unread range so it lands once", () => {
    const backend = new FakeBackend(history(20));
    backend.cached = [];
    backend.resultType = "unknown";
    const clock = { now: 0 };
    const { store, config } = open(backend, { unread: unread(undefined), now: () => clock.now });
    store.start();
    backend.settle("complete");
    settle();

    expect(store.getSnapshot().status).toBe("opening");

    store.configure({ ...config, unread: unread({ after: "005", through: "020" }) });
    settle(FRAME_MS * 2);

    expect(store.getSnapshot().landing).toMatchObject({
      target: { kind: "key", key: "006", source: "unread" },
    });
  });

  it("caps the cold wait and opens at the end", () => {
    const backend = new FakeBackend(history(20));
    backend.cached = [];
    backend.resultType = "unknown";
    const clock = { now: 0 };
    const { store } = open(backend, { unread: unread(undefined), now: () => clock.now });
    store.start();
    backend.settle("complete");
    settle();
    clock.now = OPEN_TIMEOUT_MS;
    settle(PENDING_POLL_MS);

    expect(store.getSnapshot()).toMatchObject({
      status: "ready",
      landing: { target: { kind: "end" } },
    });
  });
});

describe("publishing", () => {
  it("coalesces data changes into one publish per frame", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    const published = jest.fn();
    store.subscribe(published);

    backend.insert({ id: "011", author: "them" });
    backend.insert({ id: "012", author: "them" });

    expect(published).not.toHaveBeenCalled();
    expect(ids(store.getSnapshot().rows).at(-1)).toBe("010");

    settle();

    expect(published).toHaveBeenCalledTimes(1);
    expect(ids(store.getSnapshot().rows).slice(-2)).toEqual(["011", "012"]);
  });

  it("drops a queued publish when it stops", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    const published = jest.fn();
    store.subscribe(published);

    backend.insert({ id: "011", author: "them" });
    store.stop();
    settle();

    expect(published).not.toHaveBeenCalled();
  });
});

describe("paging", () => {
  it("keeps the opening window as it is while it is being placed", () => {
    const backend = new FakeBackend(history(30));
    const { store } = open(backend);
    store.start();
    const pagesBefore = backend.pages.length;

    store.controller.reportLayout(scrollReport(store, { offset: 0 }));
    store.controller.reportScroll(scrollReport(store, { offset: 0 }));

    expect(backend.pages.length).toBe(pagesBefore);

    place(store);

    expect(backend.pages.length).toBe(pagesBefore + 2);
  });

  it("waits for the reader to scroll before paging", () => {
    const backend = new FakeBackend(history(30));
    const { store } = open(backend);
    store.start();
    place(store);
    const pagesBefore = backend.pages.length;

    store.controller.reportLayout(scrollReport(store, { offset: 0 }));
    store.controller.reportScroll(scrollReport(store, { offset: 0, user: false }));

    expect(backend.pages.length).toBe(pagesBefore);

    store.controller.reportScroll(scrollReport(store, { offset: 0 }));

    expect(backend.pages.length).toBe(pagesBefore + 2);
  });

  it("opens one page and one cached page ahead per direction until the rows change", () => {
    const backend = new FakeBackend(history(30));
    const { store } = open(backend);
    store.start();
    place(store);
    const pagesBefore = backend.pages.length;

    store.controller.reportScroll(scrollReport(store, { offset: 0 }));
    store.controller.reportLayout(scrollReport(store, { offset: 0 }));
    store.controller.reportScroll(scrollReport(store, { offset: 0 }));

    expect(backend.pages.length).toBe(pagesBefore + 2);

    settle();
    store.controller.reportScroll(scrollReport(store, { offset: 0 }));

    expect(backend.pages.length).toBe(pagesBefore + 4);
  });

  it("chains older pages from cached rows without waiting for the server", () => {
    const backend = new FakeBackend(history(30));
    backend.resultType = "unknown";
    const { store } = open(backend);
    store.start();
    place(store);

    store.controller.reportScroll(scrollReport(store, { offset: 0 }));
    settle();

    expect(ids(store.getSnapshot().rows)[0]).toBe("020");
    expect(store.getSnapshot().startProven).toBe(false);
  });

  it("loads older pages near the top until history is proven", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    place(store);

    store.controller.reportScroll(scrollReport(store, { offset: 0 }));
    settle();

    expect(ids(store.getSnapshot().rows)).toEqual(ids(history(10)));
    expect(store.getSnapshot().startProven).toBe(true);
  });

  it("ignores metrics measured against an older row set", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    settle();
    const pagesBefore = backend.pages.length;

    store.controller.reportScroll(
      scrollReport(store, { offset: 0, version: store.getSnapshot().version - 1 }),
    );
    settle();

    expect(backend.pages.length).toBe(pagesBefore);
  });

  it("takes live rows through the head, keeps the rows it slid past, and keeps the end proven", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    place(store);

    backend.insert({ id: "011", author: "them" }, { id: "012", author: "them" });
    settle();
    store.controller.reportScroll(scrollReport(store, AT_BOTTOM));
    settle();
    backend.insert(...history(3, 13));
    settle();
    const snapshot = store.getSnapshot();

    expect(ids(snapshot.rows)).toEqual(ids(history(15)).slice(6));
    expect(isGapless(snapshot.rows)).toBe(true);
    expect(snapshot.endProven).toBe(true);
    expect(backend.pages).toEqual([SEED_PAGE]);
  });

  it("opens the page ahead once the page it grew has rows, cached or not", () => {
    const backend = new FakeBackend(history(30));
    backend.cached = history(4, 27);
    backend.resultType = "unknown";
    const { store } = open(backend);
    store.start();
    place(store);
    store.controller.reportScroll(scrollReport(store, { offset: 0 }));
    const pagesAfterGrowth = backend.pages.length;

    backend.settle("complete");
    settle();

    expect(backend.pages.length).toBe(pagesAfterGrowth + 1);
  });

  it("keeps every row while the head slides with older pages open", () => {
    const backend = new FakeBackend(history(30));
    const { store } = open(backend);
    store.start();
    place(store);
    store.controller.reportScroll(scrollReport(store, { offset: 0 }));
    settle();

    backend.insert(...history(9, 31));
    settle();
    const { rows } = store.getSnapshot();

    expect(isGapless(rows)).toBe(true);
    expect(rows[0]?.id).toBe("020");
    expect(rows.at(-1)?.id).toBe("039");
  });
});

describe("navigation", () => {
  it("lands on a loaded key in place", () => {
    const backend = new FakeBackend(history(10));
    const { store, landed } = open(backend);
    store.start();
    settle();
    const { generation } = store.getSnapshot();

    store.scrollToKey("008");
    const { landing } = store.getSnapshot();

    expect(landing).toMatchObject({
      target: { kind: "key", key: "008", source: "scroll" },
      animated: true,
      veiled: false,
    });
    expect(store.getSnapshot().generation).toBe(generation);

    store.controller.landed(landing?.id ?? -1);

    expect(landed).toEqual([{ key: "008", source: "scroll" }]);
    expect(store.getSnapshot().landing).toBe(null);
  });

  it("keeps the opening landing in progress when an instant landing replaces it", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    settle();

    store.scrollToKey("008", { animated: false });

    expect(store.getSnapshot().landing).toMatchObject({
      target: { kind: "key", key: "008", source: "scroll" },
      animated: false,
      veiled: true,
    });
  });

  it("lands an instant jump without the opening flag once the window has landed", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    settle();
    place(store);

    store.scrollToKey("008", { animated: false });

    expect(store.getSnapshot().landing).toMatchObject({ animated: false, veiled: false });
  });

  it("opens a new window around an unloaded key", () => {
    const backend = new FakeBackend(history(30));
    const { store } = open(backend);
    store.start();
    settle();
    const { generation } = store.getSnapshot();

    store.scrollToKey("010");
    settle();
    const snapshot = store.getSnapshot();

    expect(snapshot.generation).not.toBe(generation);
    expect(ids(snapshot.rows)).toEqual(ids(history(9, 6)));
    expect(snapshot).toMatchObject({ navigating: false, endProven: false });
    expect(snapshot.landing).toMatchObject({
      target: { kind: "key", key: "010", source: "scroll" },
      veiled: true,
    });
    expect(store.controller.isPinned()).toBe(false);
  });

  it("keeps the window and names the key when it no longer exists", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    settle();
    const { rows } = store.getSnapshot();

    store.scrollToKey("999");
    settle();

    expect(store.getSnapshot()).toMatchObject({ missingKey: "999", navigating: false });
    expect(store.getSnapshot().rows).toBe(rows);
  });

  it("jumps to the loaded end in place", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    settle();

    store.jumpToLatest();

    expect(store.getSnapshot().landing).toMatchObject({
      target: { kind: "end" },
      animated: true,
    });
  });

  it("reopens at the live end from an older window", () => {
    const backend = new FakeBackend(history(30));
    const { store } = open(backend);
    store.start();
    settle();
    store.scrollToKey("010");
    settle();

    store.jumpToLatest();
    settle();
    const snapshot = store.getSnapshot();

    expect(ids(snapshot.rows)).toEqual(["027", "028", "029", "030"]);
    expect(snapshot.landing).toMatchObject({ target: { kind: "end" }, veiled: true });
  });

  it("opens at a permalink", () => {
    const backend = new FakeBackend(history(30));
    const { store } = open(backend, { openAt: "012" });
    store.start();
    settle();
    const snapshot = store.getSnapshot();

    expect(ids(snapshot.rows)).toContain("012");
    expect(snapshot.landing).toMatchObject({ target: { kind: "key", key: "012", source: "open" } });
    expect(backend.pages).not.toContainEqual(SEED_PAGE);
  });
});

describe("unread", () => {
  it("lands on the first unread row written by someone else", () => {
    const rows = history(10).map((row) => (row.id === "008" ? { ...row, author: VIEWER } : row));
    const backend = new FakeBackend(rows);
    const { store } = open(backend, { unread: unread({ after: "007", through: "010" }) });
    store.start();
    const snapshot = store.getSnapshot();

    expect(backend.pages).not.toContainEqual(SEED_PAGE);
    expect(snapshot.firstUnreadKey).toBe("009");
    expect(snapshot.entries.find((entry) => entry.isFirstUnread)?.key).toBe("009");
    expect(snapshot.landing).toMatchObject({
      target: { kind: "key", key: "009", source: "unread" },
    });
  });

  it("opens one window around the read position when the range is known up front", () => {
    const backend = new FakeBackend(history(20));
    const { store } = open(backend, { unread: unread({ after: "005", through: "020" }) });
    const published = jest.fn();
    store.subscribe(published);
    store.start();
    const snapshot = store.getSnapshot();

    expect(published).toHaveBeenCalledTimes(1);
    expect(backend.pages).not.toContainEqual(SEED_PAGE);
    expect(backend.pages).toContainEqual({
      dir: "backward",
      limit: FAKE_PAGE,
      start: { id: "005" },
      inclusive: true,
    });
    expect(ids(snapshot.rows)).toEqual(ids(history(8, 2)));
    expect(snapshot.landing).toMatchObject({
      target: { kind: "key", key: "006", source: "unread" },
      veiled: true,
    });
  });

  it("opens a read chat on the head page alone", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend, { unread: unread(null) });
    store.start();
    const snapshot = store.getSnapshot();

    expect(backend.singles).toEqual([]);
    expect(backend.pages).toEqual([SEED_PAGE]);
    expect(ids(snapshot.rows)).toEqual(["007", "008", "009", "010"]);
    expect(snapshot.landing).toMatchObject({ target: { kind: "end" } });
  });

  it("re-centres on the New divider when a late range sits above the window", () => {
    const backend = new FakeBackend(history(20));
    const { store, config } = open(backend, { unread: unread(undefined) });
    store.start();
    const { generation } = store.getSnapshot();

    expect(store.getSnapshot().landing).toMatchObject({ target: { kind: "end" } });

    store.configure({ ...config, unread: unread({ after: "005", through: "020" }) });
    settle(FRAME_MS * 2);
    const snapshot = store.getSnapshot();

    expect(snapshot.generation).not.toBe(generation);
    expect(snapshot.firstUnreadKey).toBe("006");
    expect(snapshot.landing).toMatchObject({
      target: { kind: "key", key: "006", source: "unread" },
    });
  });

  it("lands in place, without a new window, when a late range is already loaded", () => {
    const backend = new FakeBackend(history(10));
    const { store, config } = open(backend, { unread: unread(undefined) });
    store.start();
    place(store);
    const { generation } = store.getSnapshot();

    store.configure({ ...config, unread: unread({ after: "008", through: "010" }) });
    settle();

    expect(store.getSnapshot().generation).toBe(generation);
    expect(store.getSnapshot().landing).toMatchObject({
      target: { kind: "key", key: "009", source: "unread" },
      animated: false,
      veiled: false,
    });
  });

  it("never moves a reader who already scrolled when the late range arrives", () => {
    const backend = new FakeBackend(history(20));
    const { store, config } = open(backend, { unread: unread(undefined) });
    store.start();
    place(store);
    store.controller.reportScroll(scrollReport(store, { offset: 3000 }));
    const { generation } = store.getSnapshot();

    store.configure({ ...config, unread: unread({ after: "005", through: "020" }) });
    settle(FRAME_MS * 2);

    expect(store.getSnapshot()).toMatchObject({ generation, landing: null });
  });

  it("re-centres when the read anchor is revised", () => {
    const backend = new FakeBackend(history(10));
    const { store, config } = open(backend, { unread: unread({ after: "008", through: "010" }) });
    store.start();
    place(store);

    store.configure({ ...config, unread: unread({ after: "006", through: "010" }) });
    settle();

    expect(store.getSnapshot().firstUnreadKey).toBe("007");
    expect(store.getSnapshot().landing).toMatchObject({
      target: { kind: "key", key: "007", source: "unread" },
      veiled: false,
    });
  });

  it("waits for a cached newer page that holds none of the unread rows", () => {
    const backend = new FakeBackend(history(20));
    backend.cached = [...history(5), { id: "017", author: VIEWER }, { id: "018", author: VIEWER }];
    backend.resultType = "unknown";
    const { store } = open(backend, { unread: unread({ after: "005", through: "020" }) });
    store.start();

    expect(store.getSnapshot().status).toBe("opening");

    backend.settle("complete");
    settle();

    expect(store.getSnapshot().landing).toMatchObject({
      target: { kind: "key", key: "006", source: "unread" },
    });
  });

  it("follows the first unread row when a cached newer page completes with earlier rows", () => {
    const backend = new FakeBackend(history(20));
    backend.cached = [...history(5), ...history(4, 17)];
    backend.resultType = "unknown";
    const { store } = open(backend, { unread: unread({ after: "005", through: "020" }) });
    store.start();
    const opened = store.getSnapshot();

    expect(opened.landing).toMatchObject({
      target: { kind: "key", key: "017", source: "unread" },
      veiled: true,
    });

    backend.settle("complete");
    settle();
    const followed = store.getSnapshot();

    expect(followed.firstUnreadKey).toBe("006");
    expect(followed.generation).toBe(opened.generation);
    expect(followed.landing).toMatchObject({
      generation: opened.generation,
      target: { kind: "key", key: "006", source: "unread" },
      veiled: true,
    });
    expect(followed.landing?.id).not.toBe(opened.landing?.id);
  });

  it("moves a reader who has not scrolled once the confirmed rows hold an earlier unread row", () => {
    const backend = new FakeBackend(history(20));
    backend.cached = [...history(5), ...history(4, 17)];
    backend.resultType = "unknown";
    const { store } = open(backend, { unread: unread({ after: "005", through: "020" }) });
    store.start();
    place(store);

    backend.settle("complete");
    settle();

    expect(store.getSnapshot().landing).toMatchObject({
      target: { kind: "key", key: "006", source: "unread" },
      animated: false,
      veiled: false,
    });
  });

  it("never follows the unread row for a reader who already scrolled", () => {
    const backend = new FakeBackend(history(20));
    backend.cached = [...history(5), ...history(4, 17)];
    backend.resultType = "unknown";
    const { store } = open(backend, { unread: unread({ after: "005", through: "020" }) });
    store.start();
    place(store);
    store.controller.reportScroll(scrollReport(store, { offset: 2000 }));

    backend.settle("complete");
    settle();

    expect(store.getSnapshot().landing).toBeNull();
  });

  it("keeps its place when only the end of the range moves", () => {
    const backend = new FakeBackend(history(10));
    const { store, config } = open(backend, { unread: unread({ after: "008", through: "010" }) });
    store.start();
    place(store);

    store.configure({ ...config, unread: unread({ after: "008", through: "009" }) });
    settle();

    expect(store.getSnapshot()).toMatchObject({ firstUnreadKey: "009", landing: null });
  });
});

describe("reading position", () => {
  it("signals the end once per newest row", () => {
    const backend = new FakeBackend(history(10));
    const { store, reached } = open(backend);
    store.start();
    settle();
    place(store);

    store.controller.reportScroll(scrollReport(store, AT_BOTTOM));
    store.controller.reportScroll(scrollReport(store, AT_BOTTOM));

    expect(reached).toEqual(["010"]);
    expect(store.getSnapshot()).toMatchObject({ isAtEnd: true, awayFromEnd: false });

    backend.insert({ id: "011", author: "them" });
    settle();
    store.controller.reportScroll(scrollReport(store, AT_BOTTOM));

    expect(reached).toEqual(["010", "011"]);
  });

  it("treats content shorter than the viewport as the end", () => {
    const backend = new FakeBackend(history(3));
    const { store, reached } = open(backend);
    store.start();
    settle();
    place(store);

    store.controller.reportScroll(
      scrollReport(store, { offset: 0, contentHeight: 300, viewportHeight: 800, user: false }),
    );

    expect(reached).toEqual(["003"]);
    expect(store.getSnapshot().isAtEnd).toBe(true);
  });

  it("stops following when the reader drags up and offers the jump", () => {
    const backend = new FakeBackend(history(10));
    const { store } = open(backend);
    store.start();
    settle();
    place(store);

    store.controller.reportScroll(scrollReport(store, AT_BOTTOM));
    store.controller.reportScroll(scrollReport(store, { offset: 3000 }));

    expect(store.controller.isPinned()).toBe(false);
    expect(store.getSnapshot()).toMatchObject({ isAtEnd: false, awayFromEnd: true });
  });
});

describe("live end for a reader who never scrolled", () => {
  const NEAR_BOTH_EDGES = { offset: 200, contentHeight: 1000, user: false };
  const NEAR_END_UNPINNED = { offset: 3800, user: false };

  const openAtUnread = () => {
    const backend = new FakeBackend(history(10));
    const opened = open(backend, { unread: unread({ after: "008", through: "010" }) });
    opened.store.start();
    place(opened.store);

    return { backend, ...opened };
  };

  it("keeps taking live rows for a pinned reader once the newer page fills", () => {
    const { backend, store } = openAtUnread();
    store.controller.reportScroll(scrollReport(store, NEAR_BOTH_EDGES));
    const opened = backend.pages.length;

    expect(store.controller.isPinned()).toBe(true);

    backend.insert(...history(4, 11));
    settle();

    expect(store.getSnapshot().endProven).toBe(false);

    store.controller.reportLayout(scrollReport(store, NEAR_BOTH_EDGES));
    settle();
    const snapshot = store.getSnapshot();

    expect(snapshot.endProven).toBe(true);
    expect(ids(snapshot.rows).at(-1)).toBe("014");
    expect(backend.pages.slice(opened)).toEqual([
      { dir: "forward", limit: FAKE_PAGE, start: { id: "012" } },
    ]);
  });

  it("leaves the newer edge alone for a reader who is not pinned", () => {
    const { backend, store } = openAtUnread();
    store.controller.reportScroll(scrollReport(store, NEAR_END_UNPINNED));
    const opened = backend.pages.length;

    expect(store.controller.isPinned()).toBe(false);

    backend.insert(...history(4, 11));
    settle();
    store.controller.reportLayout(scrollReport(store, NEAR_END_UNPINNED));
    settle();

    expect(store.getSnapshot().endProven).toBe(false);
    expect(backend.pages).toHaveLength(opened);
  });
});

describe("bounded window", () => {
  const scrolledToStart = () => {
    const backend = new FakeBackend(history(60));
    const opened = open(backend);
    opened.store.start();
    place(opened.store);
    growToStart(opened.store);

    return { backend, ...opened };
  };

  it("trims by default", () => {
    expect(CHAT_WINDOW_TRIM).toBe(true);
  });

  it("holds the whole history after scrolling to the start, before the list reports rows", () => {
    const { backend, store } = scrolledToStart();
    const snapshot = store.getSnapshot();

    expect(ids(snapshot.rows)).toEqual(ids(history(60)));
    expect(snapshot.startProven).toBe(true);
    expect(backend.live.size).toBe(16);
  });

  it("trims and freezes around the visible rows at the start, in the same generation", () => {
    const { backend, store } = scrolledToStart();
    const { generation } = store.getSnapshot();

    visible(store, "001", "004");
    const snapshot = store.getSnapshot();

    expect(backend.live.size).toBeLessThanOrEqual(3);
    expect(ids(snapshot.rows)).toEqual(ids(history(13)));
    expect(snapshot).toMatchObject({
      generation,
      startProven: true,
      endProven: false,
      awayFromEnd: true,
    });
    expect(store.controller.isPinned()).toBe(false);
  });

  it("reseeds the head after the end was trimmed", () => {
    const { store } = scrolledToStart();
    visible(store, "001", "004");

    store.jumpToLatest();
    settle();

    expect(ids(store.getSnapshot().rows)).toEqual(["057", "058", "059", "060"]);
    expect(store.getSnapshot()).toMatchObject({
      endProven: true,
      landing: { target: { kind: "end" } },
    });
  });

  it("trims history above the reader at the bottom and grows it back without a gap", () => {
    const { backend, store } = scrolledToStart();
    const { generation } = store.getSnapshot();

    visible(store, "057", "060");

    expect(backend.live.size).toBe(3);
    expect(store.getSnapshot()).toMatchObject({ generation, startProven: false, endProven: true });
    expect(ids(store.getSnapshot().rows)[0]).toBe("046");

    store.controller.reportScroll(scrollReport(store, { offset: 0 }));
    settle();
    const { rows } = store.getSnapshot();

    expect(isGapless(rows)).toBe(true);
    expect(rows[0]?.id).toBe("038");
    expect(rows.at(-1)?.id).toBe("060");
  });

  it("waits for a landing to finish before trimming", () => {
    const { store } = scrolledToStart();
    store.scrollToKey("030");

    visible(store, "001", "004");

    expect(store.getSnapshot().rows).toHaveLength(60);

    place(store);
    visible(store, "001", "004");

    expect(store.getSnapshot().rows).toHaveLength(13);
  });
});

describe("parent row edits", () => {
  const scrolledToStart = () => {
    const backend = new FakeBackend(history(60));
    const opened = open(backend);
    opened.store.start();
    place(opened.store);
    growToStart(opened.store);

    return { backend, ...opened };
  };

  const restampAt = (
    { store, backend }: { store: Store; backend: FakeBackend },
    [first, last]: [string, string],
  ) => {
    visible(store, first, last);
    const opened = backend.pages.length;
    const live = backend.live.size;
    const before = store.getSnapshot().rows;

    backend.restamp();
    settle();
    visible(store, first, last);

    return { opened, live, before, after: store.getSnapshot().rows };
  };

  it("re-renders the live end without releasing or reopening a page", () => {
    const scrolled = scrolledToStart();
    const { backend } = scrolled;
    const { opened, live, before, after } = restampAt(scrolled, ["057", "060"]);

    expect(backend.pages).toHaveLength(opened);
    expect(backend.live.size).toBe(live);
    expect(ids(after)).toEqual(ids(before));
    expect(after.at(-1)).not.toBe(before.at(-1));
  });

  it("keeps frozen and live history pages as they are while the reader is up in history", () => {
    const scrolled = scrolledToStart();
    const { backend } = scrolled;
    const { opened, live, before, after } = restampAt(scrolled, ["001", "004"]);

    expect(backend.pages).toHaveLength(opened);
    expect(backend.live.size).toBe(live);
    expect(ids(after)).toEqual(ids(before));
    expect(after[0]).not.toBe(before[0]);
  });
});
