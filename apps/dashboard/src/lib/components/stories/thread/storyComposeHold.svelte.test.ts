import type { StoryComposeState } from "@reintersect/effect/schema";
import type { StoryComposeSource } from "./types";
import { Duration } from "effect";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORY_COMPOSE_SWAP_CAP, StoryComposeHold } from "./storyComposeHold.svelte";

const CAP_MS = Duration.toMillis(STORY_COMPOSE_SWAP_CAP);

const PROMPT = "everything about pricing";

const SNAPSHOT_AT = 100;

const WRITTEN: StoryComposeSource = {
  composeState: null,
  composePrompt: null,
  composeFailure: null,
};

const composing = (state: StoryComposeState): StoryComposeSource => ({
  composeState: state,
  composePrompt: PROMPT,
  composeFailure: null,
});

const cleanups = new Set<() => void>();

const mount = (initial: StoryComposeSource | undefined) => {
  const source = $state<{ story: StoryComposeSource | undefined }>({ story: initial });
  const projection = $state({ updatedAt: SNAPSHOT_AT });
  const retry = vi.fn();
  const holder: { current?: StoryComposeHold } = {};
  const cleanup = $effect.root(() => {
    holder.current = new StoryComposeHold({
      story: () => source.story,
      projection: {
        get updatedAt() {
          return projection.updatedAt;
        },
        retry,
      },
    });
  });

  cleanups.add(cleanup);
  flushSync();

  if (holder.current === undefined) throw new Error("compose hold was not created");

  return { hold: holder.current, source, projection, retry };
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
  vi.useRealTimers();
});

describe("story compose hold", () => {
  it("shows the composing view while the story is being found or written", () => {
    const { hold, source } = mount(composing("finding"));

    expect(hold.view).toEqual({ state: "finding", prompt: PROMPT, failure: "model_failed" });

    source.story = composing("writing");
    flushSync();

    expect(hold.view?.state).toBe("writing");
  });

  it("shows nothing for a story that was already written when the page opened", () => {
    const { hold, retry } = mount(WRITTEN);

    expect(hold.view).toBeNull();
    expect(retry).not.toHaveBeenCalled();
  });

  it("keeps writing on screen until a fresher snapshot lands, and asks for one", () => {
    const { hold, source, projection, retry } = mount(composing("writing"));

    source.story = WRITTEN;
    flushSync();

    expect(hold.view?.state).toBe("writing");
    expect(retry).toHaveBeenCalledOnce();

    projection.updatedAt = SNAPSHOT_AT + 1;
    flushSync();

    expect(hold.view).toBeNull();
  });

  it("lets go after the cap when the snapshot never refreshes", () => {
    const { hold, source } = mount(composing("writing"));

    source.story = WRITTEN;
    flushSync();
    vi.advanceTimersByTime(CAP_MS);
    flushSync();

    expect(hold.view).toBeNull();
  });

  it("does not hold when the story disappears instead of finishing", () => {
    const { hold, source, retry } = mount(composing("failed"));

    source.story = undefined;
    flushSync();

    expect(hold.view).toBeNull();
    expect(retry).not.toHaveBeenCalled();
  });

  it("follows a retry from a stalled state back to finding", () => {
    const { hold, source, retry } = mount(composing("empty"));

    source.story = composing("finding");
    flushSync();

    expect(hold.view?.state).toBe("finding");
    expect(retry).not.toHaveBeenCalled();
  });
});
