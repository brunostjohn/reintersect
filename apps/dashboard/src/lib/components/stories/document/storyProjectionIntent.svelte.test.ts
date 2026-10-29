import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import StoryProjectionIntentHarness from "./StoryProjectionIntentHarness.test.svelte";

const prefetched = vi.hoisted(() => [] as Array<{ memberId: string; storyId: string }>);

vi.mock("./storyProjectionCache", () => ({
  prefetchStoryProjection: ({ memberId, storyId }: { memberId: string; storyId: string }) => {
    prefetched.push({ memberId, storyId });

    return Promise.resolve();
  },
}));

afterEach(() => {
  cleanup();
  prefetched.length = 0;
});

describe("useStoryProjectionIntent", () => {
  it("never reads a projection on hover or focus, so tabbing through rows takes no tickets", async () => {
    render(StoryProjectionIntentHarness);

    const link = screen.getByRole("link");

    await fireEvent.pointerMove(link, { pointerType: "mouse", clientX: 4, clientY: 4 });
    await fireEvent.focusIn(link);
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(prefetched).toEqual([]);
  });

  it("reads the projection when the primary button goes down on the row", async () => {
    render(StoryProjectionIntentHarness);

    const link = screen.getByRole("link");

    await fireEvent.pointerDown(link, { isPrimary: true, button: 2 });
    await fireEvent.pointerDown(link, { isPrimary: true, button: 0 });

    expect(prefetched).toEqual([{ memberId: "member-a", storyId: "story-a" }]);
  });
});
