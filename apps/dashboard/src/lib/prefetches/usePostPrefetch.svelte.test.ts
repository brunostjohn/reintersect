import { getInitialConversationEventPageQuery, queries } from "@reintersect/zero";
import { flushSync } from "svelte";
import { expect, test, vi } from "vitest";
import { usePostPrefetch } from "./usePostPrefetch.svelte";

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  prefetch: vi.fn((_options: () => { queries: unknown; ttl: unknown }) => ({})),
}));

vi.mock("$lib/components/zero", () => ({ useZeroQuery: mocks.read }));
vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: mocks.prefetch }));

test("starts known-team queries together and releases them through reactive active state", () => {
  const state = $state({ active: false, postId: "post-1", shortTtl: false });
  mocks.read.mockReturnValue({ current: undefined, stale: false });
  const dispose = $effect.root(() => {
    usePostPrefetch(() => ({
      active: state.active,
      postId: state.postId,
      teamId: "team-1",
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
      .slice(3)
      .every((option) => option.queries === undefined),
  ).toBe(true);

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
