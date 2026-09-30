import { getInitialConversationEventPageQuery, queries } from "@reintersect/zero";
import { flushSync } from "svelte";
import { beforeEach, expect, test, vi } from "vitest";
import { usePostPrefetch, usePostPrefetchIntent } from "./usePostPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  prefetch: vi.fn((_options: () => { queries: unknown; ttl: unknown }) => ({})),
}));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({ flagValue: false }),
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: mocks.read }));
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.prefetch }));

beforeEach(() => vi.clearAllMocks());

test("starts known-team queries together and releases them through reactive active state", () => {
  const state = $state({
    active: false,
    postId: "post-1",
    shortTtl: false,
    includeAgentRuns: true,
  });
  mocks.read.mockReturnValue({ current: undefined, stale: false });
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({
      active: state.active,
      postId: state.postId,
      teamId: "team-1",
      includeAgentRuns: state.includeAgentRuns,
      ttl: state.shortTtl ? "1m" : "2m",
    }));
  });
  const options = () => mocks.prefetch.mock.calls.map(([getOptions]) => getOptions());
  flushSync();
  expect(options().every((option) => option.queries === undefined)).toBe(true);

  state.active = true;
  flushSync();
  expect(mocks.read.mock.calls[0]?.[0]()).toBeUndefined();
  expect(options().slice(0, 3)).toEqual([
    { queries: queries.posts.thisPost({ postId: "post-1" }), ttl: "2m" },
    { queries: queries.posts.isSubscribed({ postId: "post-1" }), ttl: "2m" },
    {
      queries: getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" }),
      ttl: "2m",
    },
  ]);
  expect(
    options()
      .slice(3, 6)
      .every((option) => option.queries === undefined),
  ).toBe(true);

  expect(options()[6]).toEqual({
    queries: queries.ai.conversationsForPost({ postId: "post-1", teamId: "team-1" }),
    ttl: "2m",
  });
  state.includeAgentRuns = false;
  flushSync();
  expect(options()[6]?.queries).toBeUndefined();
  expect(options()[2]?.queries).toEqual(
    getInitialConversationEventPageQuery({ postId: "post-1", teamId: "team-1" }),
  );
  state.includeAgentRuns = true;

  state.postId = "post-2";
  flushSync();
  expect(options()[2]?.queries).toEqual(
    getInitialConversationEventPageQuery({ postId: "post-2", teamId: "team-1" }),
  );
  state.active = false;
  flushSync();
  expect(options().every((option) => option.queries === undefined)).toBe(true);
  state.active = true;
  flushSync();
  expect(options()[0]?.queries).toEqual(queries.posts.thisPost({ postId: "post-2" }));
  state.shortTtl = true;
  flushSync();
  expect(options().every((option) => option.ttl === "1m")).toBe(true);
  expect(mocks.read.mock.calls.every(([, getOptions]) => getOptions().ttl === "1m")).toBe(true);
  dispose();
});

test("post intent preserves target updates, focus ownership, and opt-in coverage", () => {
  const state = $state({ postId: "post-a" });
  const link = document.createElement("a");
  mocks.read.mockReturnValue({ current: undefined, stale: false });
  const dispose = $effect.root(() => {
    const prefetch = usePostPrefetchIntent(() => ({
      postId: state.postId,
      teamId: "team-1",
      includeAgentRuns: true,
    }));
    const detach = prefetch.intent(link);
    $effect(() => detach);
  });
  const activeOptions = () =>
    mocks.prefetch.mock.calls
      .map(([get]) => get())
      .filter((options) => options.queries !== undefined);

  try {
    flushSync();
    expect(activeOptions()).toEqual([]);
    link.dispatchEvent(new Event("pointerenter"));
    flushSync();
    expect(activeOptions()).toHaveLength(8);
    expect(activeOptions().every(({ ttl }) => ttl === "2m")).toBe(true);

    state.postId = "post-b";
    flushSync();
    expect(activeOptions()[0]?.queries).toEqual(queries.posts.thisPost({ postId: "post-b" }));
    link.dispatchEvent(new FocusEvent("focusin"));
    link.dispatchEvent(new Event("pointerleave"));
    flushSync();
    expect(activeOptions()).toHaveLength(8);
    link.dispatchEvent(new FocusEvent("focusout"));
    flushSync();
    expect(activeOptions()).toEqual([]);
  } finally {
    dispose();
  }
});
