import type { ChapterDefinition, ChapterPlaybackOptions, ChapterRegistration } from "./types";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ChapterDemo from "./ChapterDemo.svelte";

const analytics = vi.hoisted(() => ({ capture: vi.fn() }));
const playback = vi.hoisted(() => ({
  options: undefined as
    | { onUpdate: (elapsedMs: number) => void; onComplete: () => void }
    | undefined,
  play: vi.fn(),
  pause: vi.fn(),
  restart: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock("$lib/analytics", () => analytics);
vi.mock("./DitherField.svelte", () => ({ default: () => {} }));
vi.mock("./ProductScene.svelte", () => ({ default: () => {} }));
vi.mock("./chapter-playback", () => ({
  createChapterPlayback: (options: ChapterPlaybackOptions) => {
    playback.options = options;

    return {
      play: playback.play,
      pause: playback.pause,
      restart: playback.restart,
      destroy: playback.destroy,
    };
  },
}));

const CHAPTER: ChapterDefinition = {
  id: "discuss",
  label: "Discuss",
  title: "Read the conversation, skip the standup.",
  introduction: "Every piece of work gets its own conversation.",
  description: "Maya starts a conversation, opens an earlier one, and the team replies.",
};

const createCoordinator = () => ({
  register: vi.fn((registration: ChapterRegistration) => {
    registration.onActive(true);

    return () => {};
  }),
  update: vi.fn(),
  replay: vi.fn(),
  setSuspended: vi.fn(),
});

const stubMotion = (matches: boolean) => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches,
    media,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

const renderDemo = (coordinator: ReturnType<typeof createCoordinator>) => {
  const view = render(ChapterDemo, {
    props: { chapter: CHAPTER, coordinator, suspended: false },
  });
  const figure = view.container.querySelector<HTMLElement>("[data-chapter-demo]");
  if (!figure) throw new Error("Expected the demonstration figure");

  return { view, figure };
};

const finish = async (figure: HTMLElement) => {
  await waitFor(() => expect(playback.options).toBeDefined());
  playback.options?.onUpdate(1200);
  playback.options?.onComplete();
  await waitFor(() => expect(figure.dataset.playback).toBe("finished"));
};

beforeEach(() => {
  playback.options = undefined;
  stubMotion(false);
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("chapter demonstration replay", () => {
  it("offers the replay control only once the chapter has finished", async () => {
    const { view, figure } = renderDemo(createCoordinator());

    await waitFor(() => expect(figure.dataset.playback).toBe("playing"));
    expect(view.container.querySelector("[data-chapter-replay]")).toBeNull();

    await finish(figure);
    expect(view.container.querySelector("[data-chapter-replay]")).not.toBeNull();
  });

  it("restarts the chapter, re-arms the coordinator, and records the replay once", async () => {
    const coordinator = createCoordinator();
    const { view, figure } = renderDemo(coordinator);
    await finish(figure);

    const button = view.container.querySelector<HTMLButtonElement>("[data-chapter-replay]");
    if (!button) throw new Error("Expected the replay control");

    await fireEvent.click(button);

    expect(playback.restart).toHaveBeenCalledOnce();
    expect(figure.dataset.elapsedMs).toBe("0");
    expect(coordinator.replay).toHaveBeenCalledExactlyOnceWith("discuss");
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("landing_chapter_replayed", {
      chapter_id: "discuss",
    });
    expect(view.container.querySelector("[data-chapter-replay]")).toBeNull();
  });

  it("never offers a replay when the visitor asked for reduced motion", async () => {
    stubMotion(true);
    const coordinator = createCoordinator();
    const { view, figure } = renderDemo(coordinator);
    await tick();

    expect(coordinator.register).not.toHaveBeenCalled();
    expect(playback.options).toBeUndefined();
    expect(figure.dataset.playback).toBe("ready");
    expect(view.container.querySelector("[data-chapter-replay]")).toBeNull();
  });
});
