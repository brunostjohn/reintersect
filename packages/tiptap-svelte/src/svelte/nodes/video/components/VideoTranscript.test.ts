// @vitest-environment jsdom

import type { VideoPlayerController } from "#svelte/nodes/video/playerController.svelte.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import VideoTranscript from "./VideoTranscript.svelte";

vi.mock("@reintersect/ui", async () => ({
  Collapsible: (await import("bits-ui")).Collapsible,
  cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
}));
vi.mock("@reintersect/ui/video-player", async () => ({
  findActiveCue: (await import("effect")).Option.none,
  VideoTranscriptPanel: (await import("#svelte/nodes/externalReference/Primitive.test.svelte"))
    .default,
}));
vi.mock("@tanstack/svelte-query", () => ({
  createQuery: () => ({ data: undefined, isError: false, refetch: vi.fn() }),
  skipToken: Symbol("skipToken"),
}));

const VIEWPORT_HEIGHT = 850;
const SCROLL_MARGIN_PX = 160;

const PAUSED_AT_START = { currentTimeMs: 0 } as unknown as VideoPlayerController;

const scrollIntoView = vi.fn();
const mounted: Array<ReturnType<typeof mount>> = [];

const panelBottomAt = (bottom: number) => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect({ x: 0, y: bottom - 300, width: 600, height: 300 }),
  );
};

const render = () => {
  mounted.push(
    mount(VideoTranscript, {
      target: document.body,
      props: {
        fileUploadId: "upload-1",
        title: "demo.mp4",
        surface: "post",
        durationMs: 16_000,
        controller: PAUSED_AT_START,
        phone: false,
      },
    }),
  );
  flushSync();
};

const openTranscript = () => {
  document.querySelector("button")?.click();
  flushSync();
};

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
  vi.stubGlobal("innerHeight", VIEWPORT_HEIGHT);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));

  const computedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((element) => ({
    ...computedStyle(element),
    scrollMarginBottom: `${SCROLL_MARGIN_PX}px`,
  }));
});

afterEach(() => {
  mounted.splice(0).forEach((component) => {
    void unmount(component);
  });
  scrollIntoView.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("VideoTranscript", () => {
  it("does not scroll while the transcript starts closed", async () => {
    panelBottomAt(VIEWPORT_HEIGHT - 11);
    render();

    await nextFrame();

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls the panel end above the composer allowance when it opens under it", async () => {
    panelBottomAt(VIEWPORT_HEIGHT - 11);
    render();
    openTranscript();

    await vi.waitFor(() =>
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "end", behavior: "smooth" }),
    );
    expect(scrollIntoView).toHaveBeenCalledOnce();
  });

  it("leaves the page alone when the opened panel already clears the allowance", async () => {
    panelBottomAt(VIEWPORT_HEIGHT - SCROLL_MARGIN_PX);
    render();
    openTranscript();

    await nextFrame();
    await nextFrame();

    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
