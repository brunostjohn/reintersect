// @vitest-environment jsdom

import type { VideoAdapter } from "#svelte/nodes/video/adapter.ts";
import type { VideoPlayerController } from "#svelte/nodes/video/playerController.svelte.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_VIDEO_DATA, refreshableQuery } from "#svelte/nodes/video/adapter.ts";
import VideoTranscript from "./VideoTranscript.svelte";

const uiStubs = vi.hoisted(() => {
  const create = async () => ({
    Collapsible: (await import("bits-ui")).Collapsible,
    cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});
vi.mock("@reintersect/ui/components/Collapsible", async () => (await uiStubs()).Collapsible);
vi.mock("@reintersect/ui/video-player", async () => ({
  findActiveCue: (await import("effect")).Option.none,
  VideoTranscriptPanel: (await import("#svelte/nodes/externalReference/Primitive.test.svelte"))
    .default,
}));

const VIDEO_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/video-adapter");

const LOADING_TRANSCRIPT = refreshableQuery<never>(
  {
    current: undefined,
    status: "loading",
    stale: false,
    error: undefined,
    details: { source: "static" },
  },
  () => undefined,
);

const adapter: VideoAdapter = {
  useAsset: () => NO_VIDEO_DATA,
  usePlayback: () => NO_VIDEO_DATA,
  useTranscript: () => LOADING_TRANSCRIPT,
  posterSources: () => [],
  openMoment: () => Promise.resolve("unavailable"),
  onOutcome: () => undefined,
};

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
      context: new Map([[VIDEO_ADAPTER_KEY, adapter]]),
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
