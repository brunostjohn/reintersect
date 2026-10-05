import type { RecentTarget, SearchRow } from "./frecency.svelte";
import type { MeiliSearchIdentity } from "./meiliSearch.svelte";
import type { SearchCategory, SearchResult } from "./types";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { actionResult as action, memberResult } from "$lib/components/palette/resultFixtures";
import {
  askRow,
  createPaletteEngine,
  isFinalMode,
  phaseOf,
  SEARCH_DWELL_MS,
  searchFilterOf,
} from "./state.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  localRuntime: false,
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/constants", () => ({
  get localRuntime() {
    return mocks.localRuntime;
  },
}));

const member = (id: string, meiliScore?: number) => memberResult(id, { meiliScore });

interface PassState {
  current: SearchResult[] | null;
  loading: boolean;
  error: Error | undefined;
  identity: MeiliSearchIdentity | null;
}

const idlePass = (): PassState => ({
  current: null,
  loading: false,
  error: undefined,
  identity: null,
});

const mount = () => {
  const state = $state({
    query: "",
    category: "everything" as SearchCategory,
    agents: true,
    zero: [] as SearchResult[],
    keyword: idlePass(),
    hybrid: idlePass(),
    recent: [] as RecentTarget[],
  });
  const identity = (mode: "keyword" | "hybrid"): MeiliSearchIdentity => ({
    query: state.query.trim(),
    category: state.category,
    mode,
    orgId: "org-1",
  });
  const created: { engine?: ReturnType<typeof createPaletteEngine> } = {};
  const dispose = $effect.root(() => {
    created.engine = createPaletteEngine({
      auth: () => ({ orgId: "org-1" }),
      query: () => state.query,
      category: () => state.category,
      agentsEnabled: () => state.agents,
      actions: () => [action("home", "Home"), action("drafts", "Drafts")],
      frecency: {
        scoreFor: (key) => (key === "member:b" ? 300 : 0),
        recentTargets: (limit) => state.recent.slice(0, limit),
      },
      zero: {
        get results() {
          return state.zero;
        },
        loading: false,
      },
      meili: {
        keyword: state.keyword,
        hybrid: state.hybrid,
        isCurrent: (candidate) =>
          candidate !== null &&
          candidate.query === state.query.trim() &&
          candidate.category === state.category &&
          candidate.orgId === "org-1",
      },
    });
  });

  flushSync();

  if (!created.engine) throw new Error("engine was not created");

  return { engine: created.engine, state, identity, dispose };
};

const keys = (engine: ReturnType<typeof createPaletteEngine>) =>
  engine.display.rows.map(({ result }) => result.key);

describe("pure helpers", () => {
  it("derives the phase from the query and the current passes", () => {
    expect(phaseOf({ query: "", keywordCurrent: true, hybridCurrent: true })).toBe("idle");
    expect(phaseOf({ query: "a", keywordCurrent: true, hybridCurrent: true })).toBe("hybrid");
    expect(phaseOf({ query: "a", keywordCurrent: true, hybridCurrent: false })).toBe("keyword");
    expect(phaseOf({ query: "a", keywordCurrent: false, hybridCurrent: false })).toBe("instant");
  });

  it("treats keyword as final only without a hybrid pass", () => {
    expect(isFinalMode({ phase: "hybrid", hybridFailed: false, hybridDisabled: false })).toBe(true);
    expect(isFinalMode({ phase: "keyword", hybridFailed: false, hybridDisabled: false })).toBe(
      false,
    );
    expect(isFinalMode({ phase: "keyword", hybridFailed: true, hybridDisabled: false })).toBe(true);
    expect(isFinalMode({ phase: "keyword", hybridFailed: false, hybridDisabled: true })).toBe(true);
    expect(isFinalMode({ phase: "instant", hybridFailed: true, hybridDisabled: true })).toBe(false);
  });

  it("maps palette categories to analytics filters", () => {
    expect(searchFilterOf("agentChats")).toBe("agent_chats");
    expect(searchFilterOf("calls")).toBe("calls");
    expect(searchFilterOf("decisions")).toBe("decisions");
    expect(askRow("  why  ")).toMatchObject({ key: "askAgent:ask", title: "why" });
  });
});

describe("createPaletteEngine", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.localRuntime = false;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows recents, top actions, and the ask row for an empty query", () => {
    const { engine, state, dispose } = mount();
    const recentRow = {
      type: "action",
      selectedActionId: "drafts",
      createdAt: 1,
    } as unknown as SearchRow;

    state.recent = [{ key: "action:drafts", row: recentRow }];
    flushSync();

    expect(engine.phase).toBe("idle");
    expect(engine.display.rows.map(({ result }) => result.key)).toEqual([
      "action:drafts",
      "action:home",
      "askAgent:ask",
    ]);

    dispose();
  });

  it("shows only the current category's blank results in server order", () => {
    const { engine, state, identity, dispose } = mount();
    state.category = "people";
    state.keyword.current = [member("a"), member("b")];
    state.keyword.identity = identity("keyword");
    flushSync();

    expect(engine.display.rows.map(({ result }) => result.key)).toEqual(["member:a", "member:b"]);
    engine.markHighlightMoved();
    expect(engine.pinnedOrder).toEqual(["member:a", "member:b"]);

    state.category = "files";
    flushSync();
    expect(engine.display.rows.map(({ result }) => result.key)).toEqual(["member:a", "member:b"]);
    state.keyword.error = new Error("unavailable");
    flushSync();
    expect(engine.display.unavailable).toBe(true);
    dispose();
  });

  it("keeps the visible category until blank keyword results complete", () => {
    const { engine, state, identity, dispose } = mount();
    state.category = "people";
    state.keyword.current = [member("a")];
    state.keyword.identity = identity("keyword");
    flushSync();

    state.category = "files";
    flushSync();
    expect(engine.loading).toBe(true);
    expect(engine.display.rows.map(({ result }) => result.key)).toEqual(["member:a"]);
    expect(engine.display.category).toBe("people");

    state.keyword.current = [];
    state.keyword.identity = identity("keyword");
    state.hybrid.loading = true;
    flushSync();
    expect(engine.loading).toBe(false);
    expect(engine.display.rows).toEqual([]);
    dispose();
  });

  it("keeps an empty typed search pending until hybrid completes", () => {
    const { engine, state, identity, dispose } = mount();
    state.query = "member";
    state.category = "people";
    state.keyword.current = [member("a")];
    state.keyword.identity = identity("keyword");
    flushSync();

    state.query = "unmatched";
    state.category = "files";
    state.keyword.current = [];
    state.keyword.identity = identity("keyword");
    state.hybrid.loading = true;
    flushSync();
    expect(engine.loading).toBe(true);
    expect(engine.display.query).toBe("member");
    expect(engine.display.rows.map(({ result }) => result.key)).toContain("member:a");

    state.hybrid.current = [];
    state.hybrid.identity = identity("hybrid");
    state.hybrid.loading = false;
    flushSync();
    expect(engine.loading).toBe(false);

    state.query = "another query";
    flushSync();
    expect(engine.loading).toBe(true);
    expect(engine.display.query).toBe("unmatched");
    expect(engine.display.loading).toBe(false);
    dispose();
  });

  it("updates the Ask action immediately while retaining the previous search", () => {
    const { engine, state, identity, dispose } = mount();
    state.query = "old question";
    state.keyword.current = [];
    state.keyword.identity = identity("keyword");
    state.hybrid.current = [];
    state.hybrid.identity = identity("hybrid");
    flushSync();

    state.query = "new question";
    flushSync();
    expect(engine.loading).toBe(true);
    expect(engine.display.query).toBe("old question");
    expect(engine.display.rows.find(({ result }) => result.kind === "askAgent")?.result.title).toBe(
      "new question",
    );

    state.agents = false;
    flushSync();
    expect(engine.display.rows.some(({ result }) => result.kind === "askAgent")).toBe(false);
    dispose();
  });

  it("upgrades from instant to keyword to hybrid results", () => {
    const { engine, state, identity, dispose } = mount();

    state.query = "me";
    state.zero = [member("a")];
    flushSync();

    expect(engine.phase).toBe("instant");
    expect(keys(engine)).toEqual(["member:a", "askAgent:ask"]);

    state.keyword.current = [member("c", 0.9)];
    state.keyword.identity = identity("keyword");
    flushSync();

    expect(engine.phase).toBe("keyword");
    expect(keys(engine)).toEqual(["member:c", "member:a", "askAgent:ask"]);

    state.hybrid.current = [member("b", 0.8)];
    state.hybrid.identity = identity("hybrid");
    flushSync();

    expect(engine.phase).toBe("hybrid");
    expect(keys(engine)).toEqual(["member:b", "member:c", "member:a", "askAgent:ask"]);
    expect(engine.resultCount).toBe(3);

    dispose();
  });

  it("keeps the previous Meilisearch rows under fresh Zero rows while the next pass is pending", () => {
    const { engine, state, identity, dispose } = mount();

    state.query = "me";
    state.keyword.current = [member("c", 0.9)];
    state.keyword.identity = identity("keyword");
    state.hybrid.current = [member("b", 0.8)];
    state.hybrid.identity = identity("hybrid");
    flushSync();

    state.query = "mem";
    state.zero = [member("a")];
    state.keyword.loading = true;
    flushSync();

    expect(engine.phase).toBe("instant");
    expect(keys(engine)).toEqual(["member:b", "member:c", "member:a", "askAgent:ask"]);

    state.keyword.loading = false;
    state.keyword.current = [member("d", 0.75)];
    state.keyword.identity = identity("keyword");
    flushSync();

    expect(keys(engine)).toEqual(["member:d", "member:a", "askAgent:ask"]);

    state.query = "memb";
    state.category = "people";
    flushSync();

    expect(keys(engine)).toEqual(["member:a", "askAgent:ask"]);

    state.category = "everything";
    state.keyword.error = new Error("down");
    flushSync();

    expect(keys(engine)).toEqual(["member:b", "member:a", "askAgent:ask"]);

    dispose();
  });

  it("does not pin retained rows to the new search", () => {
    const { engine, state, identity, dispose } = mount();
    state.category = "people";
    state.keyword.current = [member("a")];
    state.keyword.identity = identity("keyword");
    flushSync();

    state.query = "member";
    state.category = "everything";
    flushSync();
    expect(engine.display.category).toBe("people");
    engine.markHighlightMoved();
    expect(engine.pinnedOrder).toBeNull();

    state.hybrid.current = [member("b", 0.9), member("a", 0.1)];
    state.hybrid.identity = identity("hybrid");
    flushSync();
    expect(keys(engine)[0]).toBe("member:b");
    engine.markHighlightMoved();
    expect(engine.pinnedOrder?.[0]).toBe("member:b");
    dispose();
  });

  it("pins the rendered order once the highlight moves until the query changes", () => {
    const { engine, state, identity, dispose } = mount();

    state.query = "me";
    state.zero = [member("a")];
    flushSync();
    engine.markHighlightMoved();
    state.hybrid.current = [member("b", 0.9)];
    state.hybrid.identity = identity("hybrid");
    flushSync();

    expect(keys(engine)).toEqual(["member:a", "askAgent:ask", "member:b"]);

    state.query = "mem";
    state.hybrid.identity = identity("hybrid");
    flushSync();

    expect(engine.pinnedOrder).toBeNull();
    expect(keys(engine)[0]).toBe("member:b");

    dispose();
  });

  it("reports unavailable when both passes errored", () => {
    const { engine, state, dispose } = mount();

    state.query = "me";
    state.keyword.error = new Error("down");
    flushSync();

    expect(engine.display.unavailable).toBe(false);

    state.hybrid.error = new Error("down");
    flushSync();

    expect(engine.display.unavailable).toBe(true);

    dispose();
  });

  it("holds final once the last pass a query can reach has landed", () => {
    const { engine, state, identity, dispose } = mount();

    state.query = "me";
    flushSync();

    expect(engine.final).toBe(false);

    state.keyword.current = [member("a", 0.9)];
    state.keyword.identity = identity("keyword");
    flushSync();

    expect(engine.phase).toBe("keyword");
    expect(engine.final).toBe(false);

    state.hybrid.error = new Error("down");
    flushSync();

    expect(engine.final).toBe(true);

    state.hybrid.error = undefined;
    state.hybrid.current = [member("b", 0.8)];
    state.hybrid.identity = identity("hybrid");
    flushSync();

    expect(engine.phase).toBe("hybrid");
    expect(engine.final).toBe(true);

    dispose();
  });

  it("tracks a search once after dwelling in the final mode", () => {
    const { state, identity, dispose } = mount();

    state.query = "missing";
    state.hybrid.current = [];
    state.hybrid.identity = identity("hybrid");
    flushSync();
    vi.advanceTimersByTime(SEARCH_DWELL_MS - 1);

    expect(mocks.capture).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(mocks.capture.mock.calls).toEqual([
      [
        "search_performed",
        {
          filter: "everything",
          query_length: 7,
          result_count: 0,
          search_mode: "hybrid",
          search_surface: "palette",
        },
      ],
      ["empty_state_shown", { filter: "everything", kind: "search_results", query_length: 7 }],
    ]);

    state.agents = false;
    flushSync();
    vi.advanceTimersByTime(SEARCH_DWELL_MS);

    expect(mocks.capture).toHaveBeenCalledTimes(2);

    dispose();
  });

  it("tracks keyword mode on the local runtime", () => {
    mocks.localRuntime = true;

    const { state, identity, dispose } = mount();

    state.query = "me";
    state.keyword.current = [member("a", 0.5)];
    state.keyword.identity = identity("keyword");
    flushSync();
    vi.advanceTimersByTime(SEARCH_DWELL_MS);

    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("search_performed", {
      filter: "everything",
      query_length: 2,
      result_count: 1,
      search_mode: "keyword",
      search_surface: "palette",
    });

    dispose();
  });
});
