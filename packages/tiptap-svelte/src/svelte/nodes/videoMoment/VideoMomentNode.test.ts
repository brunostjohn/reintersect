// @vitest-environment jsdom

import type { VideoAdapter } from "#svelte/nodes/video/adapter.ts";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_VIDEO_DATA } from "#svelte/nodes/video/adapter.ts";
import VideoMomentNode from "./VideoMomentNode.svelte";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

const uiStubs = vi.hoisted(() => {
  const create = () => ({
    cn: (...classes: ReadonlyArray<unknown>) => classes.filter(Boolean).join(" "),
  });
  const cache: { stubs?: Promise<Awaited<ReturnType<typeof create>>> } = {};

  return () => (cache.stubs ??= Promise.resolve(create()));
});

vi.mock("@reintersect/ui/utils", async (importOriginal) => {
  const { cn } = await uiStubs();

  return { ...(await importOriginal<Record<string, unknown>>()), cn };
});

const VIDEO_ADAPTER_KEY = Symbol.for("@reintersect/tiptap/video-adapter");
const VIDEO_PLAYER_REGISTRY_KEY = Symbol.for("@reintersect/tiptap/video-player-registry");
const RICH_CONTENT_INTERACTIVE_KEY = Symbol.for("@reintersect/tiptap/rich-content-interactive");

const MOMENT = { assetId: "upload-1", timeMs: 42_000, label: "Seat pricing" };

const staticAdapter = (openMoment: VideoAdapter["openMoment"]): VideoAdapter => ({
  useAsset: () => NO_VIDEO_DATA,
  usePlayback: () => NO_VIDEO_DATA,
  posterSources: () => [],
  openMoment,
  onOutcome: () => undefined,
});

const mounted: Array<ReturnType<typeof mount>> = [];

const render = (context: ReadonlyArray<readonly [symbol, unknown]>, interactive = true) => {
  mounted.push(
    mount(VideoMomentNode, {
      target: document.body,
      props: MOMENT,
      context: new Map<unknown, unknown>([
        [RICH_CONTENT_INTERACTIVE_KEY, { current: interactive }],
        ...context,
      ]),
    }),
  );
  flushSync();
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
  toastError.mockReset();
});

describe("VideoMomentNode with a static video adapter", () => {
  it("opens the moment through the adapter when no player is mounted", async () => {
    const openMoment = vi.fn<VideoAdapter["openMoment"]>(() => Promise.resolve("navigated"));
    render([[VIDEO_ADAPTER_KEY, staticAdapter(openMoment)]]);

    document.querySelector<HTMLButtonElement>("button[data-type='videoMoment']")?.click();

    await vi.waitFor(() => expect(openMoment).toHaveBeenCalledWith(MOMENT));
    expect(toastError).not.toHaveBeenCalled();
  });

  it("tells the reader when the adapter cannot open the moment", async () => {
    render([[VIDEO_ADAPTER_KEY, staticAdapter(() => Promise.resolve("unavailable"))]]);

    document.querySelector<HTMLButtonElement>("button[data-type='videoMoment']")?.click();

    await vi.waitFor(() => expect(toastError).toHaveBeenCalledOnce());
  });

  it("seeks a mounted player before asking the adapter", () => {
    const openMoment = vi.fn<VideoAdapter["openMoment"]>();
    const seekTo = vi.fn(() => true);
    render([
      [VIDEO_ADAPTER_KEY, staticAdapter(openMoment)],
      [VIDEO_PLAYER_REGISTRY_KEY, { has: () => true, seekTo }],
    ]);

    document.querySelector<HTMLButtonElement>("button[data-type='videoMoment']")?.click();

    expect(seekTo).toHaveBeenCalledWith("upload-1", 42_000, { play: true, source: "moment_chip" });
    expect(openMoment).not.toHaveBeenCalled();
  });

  it("renders the static chip while the row is not interactive", () => {
    render([[VIDEO_ADAPTER_KEY, staticAdapter(vi.fn())]], false);

    expect(document.querySelector("button")).toBeNull();
    expect(document.querySelector("[data-type='videoMoment']")?.getAttribute("data-time-ms")).toBe(
      "42000",
    );
  });
});

describe("VideoMomentNode without a video adapter", () => {
  it("renders the chip and ignores activation instead of throwing", () => {
    render([]);

    document.querySelector<HTMLButtonElement>("button[data-type='videoMoment']")?.click();

    expect(document.querySelector("button[data-type='videoMoment']")).not.toBeNull();
    expect(toastError).not.toHaveBeenCalled();
  });
});
