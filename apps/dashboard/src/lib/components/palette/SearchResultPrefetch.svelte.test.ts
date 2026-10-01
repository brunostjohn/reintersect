import type { DecisionSearchResult, PostSearchResult, ReplySearchResult } from "$lib/search/types";
import { cleanup, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SearchResultPrefetchHarness from "./SearchResultPrefetchHarness.test.svelte";
import { STORY_DECISION, STORY_POST, STORY_REPLY } from "./storyFixtures";

const prefetchOptions = vi.hoisted(() => ({
  intent: [] as Record<string, unknown>[],
  direct: [] as Record<string, unknown>[],
}));

vi.mock("$lib/prefetches/usePostPrefetch.svelte", () => ({
  usePostPrefetchIntent: (getOptions: () => Record<string, unknown>) => {
    prefetchOptions.intent.push(getOptions());

    return { intent: () => undefined };
  },
  usePostPrefetch: (getOptions: () => Record<string, unknown>) => {
    prefetchOptions.direct.push(getOptions());
  },
}));

vi.mock("$lib/prefetches/usePrefetchIntent.svelte", () => ({
  INTENT_PREFETCH_TTL: "1m",
  usePrefetchIntent: () => ({ active: true, attach: () => undefined }),
}));

vi.mock("@reintersect/zero-svelte", () => ({ usePrefetch: () => undefined }));
vi.mock("@reintersect/zero", () => ({ queries: { decisions: { byId: () => ({}) } } }));
vi.mock("$lib/components/zero", () => ({ useZeroQuery: () => ({ current: undefined }) }));

afterEach(cleanup);

beforeEach(() => {
  prefetchOptions.intent = [];
  prefetchOptions.direct = [];
});

const renderResult = (result: PostSearchResult | ReplySearchResult | DecisionSearchResult) =>
  render(SearchResultPrefetchHarness, { result });

describe("palette result prefetch", () => {
  it("passes a post's known team ID to the intent prefetch", () => {
    renderResult(STORY_POST);

    expect(prefetchOptions.intent).toEqual([
      { postId: STORY_POST.id, teamId: STORY_POST.teamId, includeAgentRuns: true },
    ]);
  });

  it("passes a reply's known team ID to the intent prefetch", () => {
    renderResult(STORY_REPLY);

    expect(prefetchOptions.intent).toEqual([
      {
        postId: STORY_REPLY.postId,
        teamId: STORY_REPLY.teamId,
        replyId: STORY_REPLY.id,
        includeAgentRuns: true,
      },
    ]);
  });

  it("passes a decision's known team ID to the active prefetch", () => {
    renderResult(STORY_DECISION);

    expect(prefetchOptions.direct).toEqual([
      expect.objectContaining({ postId: STORY_DECISION.postId, teamId: STORY_DECISION.teamId }),
    ]);
  });
});
