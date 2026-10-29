import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { Array } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";
import StoryOpenPrefetchHarness from "./StoryOpenPrefetchHarness.test.svelte";

const projections = vi.hoisted(() => [] as Array<{ memberId: string; storyId: string }>);

vi.mock("$lib/components/stories/document/storyProjectionCache", () => ({
  prefetchStoryProjection: ({ memberId, storyId }: { memberId: string; storyId: string }) => {
    projections.push({ memberId, storyId });

    return Promise.resolve();
  },
}));

const STORY_PAGE_QUERIES = [
  "stories.byId",
  "stories.phaseChanges",
  "stories.reactions",
  "stories.guidance",
  "stories.settled",
  "stories.historyMoments",
  "stories.myRuns",
  "stories.activity",
  "stories.sources",
];

const queryNames = (preloaded: ReadonlyArray<string>) =>
  Array.dedupe(Array.map(preloaded, (entry) => entry.slice(0, entry.indexOf(":"))));

const settle = () => vi.advanceTimersByTimeAsync(1);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  projections.length = 0;
});

describe("provideStoryOpenPrefetch", () => {
  it("preloads nothing for a pointer passing over a story", async () => {
    const preloaded: Array<string> = [];

    render(StoryOpenPrefetchHarness, { preloaded });

    await fireEvent.pointerMove(screen.getByText("Story A"), {
      pointerType: "mouse",
      movementX: 4,
      movementY: 0,
    });
    await fireEvent.pointerLeave(screen.getByText("Story A"));
    await vi.advanceTimersByTimeAsync(PREFETCH_INTENT_REST_MS * 2);

    expect(preloaded).toEqual([]);
    expect(projections).toEqual([]);
  });

  it("preloads every query the story page mounts and its projection once the pointer rests", async () => {
    const preloaded: Array<string> = [];

    render(StoryOpenPrefetchHarness, { preloaded });

    await fireEvent.pointerMove(screen.getByText("Story A"), {
      pointerType: "mouse",
      movementX: 4,
      movementY: 0,
    });
    await vi.advanceTimersByTimeAsync(PREFETCH_INTENT_REST_MS + 10);
    await settle();

    expect(queryNames(preloaded)).toEqual(STORY_PAGE_QUERIES);
    expect(Array.filter(preloaded, (entry) => entry.startsWith("stories.sources"))).toHaveLength(2);
    expect(Array.every(preloaded, (entry) => entry.includes('"story-a"'))).toBe(true);
    expect(projections).toEqual([{ memberId: "member-a", storyId: "story-a" }]);
  });

  it("moves the preload to the story you press, without repeating one already warm", async () => {
    const preloaded: Array<string> = [];

    render(StoryOpenPrefetchHarness, { preloaded });

    await fireEvent.focusIn(screen.getByText("Story A"));
    await settle();
    await fireEvent.focusIn(screen.getByText("Story A"));
    await fireEvent.pointerDown(screen.getByText("Story B"), { isPrimary: true, button: 0 });
    await settle();

    expect(projections).toEqual([
      { memberId: "member-a", storyId: "story-a" },
      { memberId: "member-a", storyId: "story-b" },
    ]);
    expect(Array.some(preloaded, (entry) => entry.includes('"story-b"'))).toBe(true);
  });
});
