import type { SearchCategory } from "./types";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HYBRID_DEBOUNCE_MS, KEYWORD_DEBOUNCE_MS } from "./meiliQueries";
import { createMeiliSearchRunner } from "./meiliSearch.svelte";

interface MultiSearchRequest {
  queries: { indexUid: string; q: string; hybrid?: { semanticRatio: number } }[];
}

interface MultiSearchInit {
  headers: Record<string, string>;
  signal: AbortSignal;
}

const mocks = vi.hoisted(() => ({
  localRuntime: false,
  multiSearch: vi.fn<(request: MultiSearchRequest, init: MultiSearchInit) => Promise<unknown>>(),
}));

vi.mock("meilisearch", () => ({
  Meilisearch: class MockMeilisearch {
    multiSearch = mocks.multiSearch;
  },
}));

vi.mock("$lib/constants", () => ({
  MEILISEARCH_URL: "http://meili.test",
  get localRuntime() {
    return mocks.localRuntime;
  },
}));

const memberHit = (id: string) => ({
  id,
  name: `Member ${id}`,
  _federation: { indexUid: "members", queriesPosition: 0, weightedRankingScore: 0.5 },
});

const directMessageHit = {
  id: "dm-1",
  authorMemberId: "member-2",
  recipientMemberId: "member-1",
  authorName: "Alex Morgan",
  text: "Ada sent the contract back",
  createdAt: 1_785_578_400,
  _federation: { indexUid: "directMessages", queriesPosition: 0, weightedRankingScore: 0.6 },
};

const queriedIndexes = (call: number) =>
  mocks.multiSearch.mock.calls[call]?.[0].queries.map(({ indexUid }) => indexUid);

const respondWith = (ids: string[]) => Promise.resolve({ hits: ids.map(memberHit) });

const hangUntilAborted = (init: MultiSearchInit) =>
  new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(new Error("request aborted")));
  });

const semanticRatios = () =>
  mocks.multiSearch.mock.calls.map(([request]) => request.queries[0]?.hybrid?.semanticRatio);

const mount = () => {
  const state = $state({
    query: "",
    category: "people" as SearchCategory,
    memoryExtras: true,
    callsEnabled: true,
    directMessagesEnabled: false,
    enabled: true,
  });
  const created: { runner?: ReturnType<typeof createMeiliSearchRunner> } = {};

  const dispose = $effect.root(() => {
    created.runner = createMeiliSearchRunner({
      auth: () => ({
        meilisearchToken: "token-1",
        orgId: "org-1",
        userId: "user-1",
        memberId: "member-1",
      }),
      query: () => state.query,
      category: () => state.category,
      memoryExtras: () => state.memoryExtras,
      callsEnabled: () => state.callsEnabled,
      directMessagesEnabled: () => state.directMessagesEnabled,
      enabled: () => state.enabled,
    });
  });

  flushSync();

  if (!created.runner) throw new Error("runner was not created");

  return { runner: created.runner, state, dispose };
};

const type = (state: { query: string }, query: string) => {
  state.query = query;
  flushSync();
};

describe("createMeiliSearchRunner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.localRuntime = false;
    mocks.multiSearch.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("drops a debounced search once the runner is destroyed", async () => {
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));

    const { state, dispose } = mount();

    type(state, "ad");
    dispose();
    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS);

    expect(mocks.multiSearch).not.toHaveBeenCalled();
  });

  it("debounces keyword and hybrid searches separately", async () => {
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));

    const { runner, state, dispose } = mount();

    type(state, "a");
    type(state, "ad");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS - 1);

    expect(mocks.multiSearch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);

    expect(semanticRatios()).toEqual([0]);
    expect(mocks.multiSearch.mock.calls[0]?.[0].queries[0]?.q).toBe("ad");
    expect(mocks.multiSearch.mock.calls[0]?.[1].headers).toEqual({ "X-MS-USER-ID": "user-1" });

    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS - KEYWORD_DEBOUNCE_MS);

    expect(semanticRatios()).toEqual([0, 0.5]);
    expect(runner.keyword.current?.map((result) => result.key)).toEqual(["member:a"]);
    expect(runner.hybrid.identity).toEqual({
      query: "ad",
      category: "people",
      mode: "hybrid",
      orgId: "org-1",
    });
    expect(runner.isCurrent(runner.keyword.identity)).toBe(true);

    dispose();
  });

  it("aborts a superseded request and keeps the newer result", async () => {
    mocks.localRuntime = true;
    mocks.multiSearch
      .mockImplementationOnce((_request, init) => hangUntilAborted(init))
      .mockImplementationOnce(() => respondWith(["b"]));

    const { runner, state, dispose } = mount();

    type(state, "a");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);
    type(state, "ab");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(mocks.multiSearch.mock.calls[0]?.[1].signal.aborted).toBe(true);
    expect(runner.keyword.error).toBeUndefined();
    expect(runner.keyword.current?.map((result) => result.key)).toEqual(["member:b"]);
    expect(runner.isCurrent(runner.keyword.identity)).toBe(true);

    dispose();
  });

  it("retains the stale result when a later search fails", async () => {
    mocks.localRuntime = true;
    mocks.multiSearch
      .mockImplementationOnce(() => respondWith(["a"]))
      .mockImplementationOnce(() => Promise.reject(new Error("meili down")));

    const { runner, state, dispose } = mount();

    type(state, "a");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);
    type(state, "ab");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(runner.keyword.error?.message).toBe("meili down");
    expect(runner.keyword.current?.map((result) => result.key)).toEqual(["member:a"]);
    expect(runner.isCurrent(runner.keyword.identity)).toBe(false);

    dispose();
  });

  it("does not expose a previous filter's error during the next debounce", async () => {
    mocks.localRuntime = true;
    mocks.multiSearch.mockRejectedValueOnce(new Error("down"));
    const { runner, state, dispose } = mount();
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);
    expect(runner.keyword.error).toBeDefined();

    state.category = "circles";
    flushSync();
    expect(runner.keyword.error).toBeUndefined();
    dispose();
  });

  it("skips the hybrid search on the local runtime", async () => {
    mocks.localRuntime = true;
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));

    const { runner, state, dispose } = mount();

    type(state, "a");
    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS);

    expect(mocks.multiSearch).toHaveBeenCalledTimes(1);
    expect(mocks.multiSearch.mock.calls[0]?.[0].queries[0]?.hybrid).toBeUndefined();
    expect(runner.hybrid.current).toBeNull();

    dispose();
  });

  it("re-runs and stops searching agent chats when memory extras go off", async () => {
    mocks.localRuntime = true;
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));

    const { runner, state, dispose } = mount();

    state.category = "agentChats";
    type(state, "ada");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(mocks.multiSearch.mock.calls[0]?.[0].queries[0]?.indexUid).toBe("agentConversations");
    expect(runner.keyword.current?.map((result) => result.key)).toEqual(["member:a"]);

    state.memoryExtras = false;
    flushSync();
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(mocks.multiSearch).toHaveBeenCalledTimes(1);
    expect(runner.keyword.current).toEqual([]);

    dispose();
  });

  it("re-runs and stops searching calls when the calls flag goes off", async () => {
    mocks.localRuntime = true;
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));

    const { runner, state, dispose } = mount();

    state.category = "calls";
    type(state, "ada");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(mocks.multiSearch.mock.calls[0]?.[0].queries.map(({ indexUid }) => indexUid)).toEqual([
      "calls",
    ]);

    state.callsEnabled = false;
    flushSync();
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(mocks.multiSearch).toHaveBeenCalledTimes(1);
    expect(runner.keyword.current).toEqual([]);

    dispose();
  });

  it("never queries the direct messages index while direct messages are off", async () => {
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));

    const { state, dispose } = mount();

    state.category = "everything";
    type(state, "ada");
    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS);

    expect(mocks.multiSearch).toHaveBeenCalledTimes(2);
    expect(queriedIndexes(0)).not.toContain("directMessages");
    expect(queriedIndexes(1)).not.toContain("directMessages");

    dispose();
  });

  it("searches direct messages once they are on and names the other person", async () => {
    mocks.localRuntime = true;
    mocks.multiSearch.mockImplementation(() => Promise.resolve({ hits: [directMessageHit] }));

    const { runner, state, dispose } = mount();

    state.category = "everything";
    state.directMessagesEnabled = true;
    type(state, "ada");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(queriedIndexes(0)).toContain("directMessages");
    expect(runner.keyword.current).toEqual([
      expect.objectContaining({
        key: "directMessage:dm-1",
        partnerId: "member-2",
        mine: false,
      }),
    ]);

    dispose();
  });

  it("re-runs without direct messages when they go off", async () => {
    mocks.localRuntime = true;
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));

    const { state, dispose } = mount();

    state.category = "everything";
    state.directMessagesEnabled = true;
    type(state, "ada");
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(queriedIndexes(0)).toContain("directMessages");

    state.directMessagesEnabled = false;
    flushSync();
    await vi.advanceTimersByTimeAsync(KEYWORD_DEBOUNCE_MS);

    expect(mocks.multiSearch).toHaveBeenCalledTimes(2);
    expect(queriedIndexes(1)).not.toContain("directMessages");

    dispose();
  });

  it("fetches blank category results once and refreshes when the filter changes", async () => {
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));
    const { runner, state, dispose } = mount();

    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS);

    expect(mocks.multiSearch).toHaveBeenCalledTimes(1);
    expect(mocks.multiSearch.mock.calls[0]?.[0].queries[0]).toMatchObject({
      q: "",
      indexUid: "members",
      sort: ["createdAt:desc"],
    });
    expect(runner.isCurrent(runner.keyword.identity)).toBe(true);
    expect(runner.hybrid.current).toBeNull();

    state.category = "circles";
    flushSync();
    expect(runner.isCurrent(runner.keyword.identity)).toBe(false);
    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS);

    expect(mocks.multiSearch).toHaveBeenCalledTimes(2);
    expect(mocks.multiSearch.mock.calls[1]?.[0].queries[0]).toMatchObject({
      q: "",
      indexUid: "circles",
      sort: ["name:asc"],
    });
    dispose();
  });

  it("skips fetching for unfiltered blank queries and when disabled", async () => {
    mocks.multiSearch.mockImplementation(() => respondWith(["a"]));

    const { state, dispose } = mount();

    state.category = "everything";
    type(state, "   ");
    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS);
    state.enabled = false;
    type(state, "ada");
    await vi.advanceTimersByTimeAsync(HYBRID_DEBOUNCE_MS);

    expect(mocks.multiSearch).not.toHaveBeenCalled();

    dispose();
  });
});
