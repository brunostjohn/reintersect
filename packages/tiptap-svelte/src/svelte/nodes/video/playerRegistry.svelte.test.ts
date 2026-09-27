// @vitest-environment jsdom

import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VideoPlayerController } from "./playerController.svelte.ts";
import { PENDING_VIDEO_SEEK_TTL_MS, VideoPlayerRegistry } from "./playerRegistry.svelte.ts";

vi.mock("@reintersect/ui/video-player", () => ({
  VideoController: class FakeVideoController {
    readonly root = null;
    readonly seekTo = vi.fn();
  },
}));

const ASSET_ID = "upload-1";

const createPlayer = () => {
  const root = document.createElement("div");
  const scrollIntoView = vi.fn();
  const seekFrom = vi.fn();
  root.scrollIntoView = scrollIntoView;
  document.body.append(root);

  return {
    root,
    scrollIntoView,
    seekFrom,
    controller: { seekFrom } as unknown as VideoPlayerController,
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("VideoPlayerRegistry", () => {
  it("applies a pending seek when the player registers", () => {
    const registry = new VideoPlayerRegistry();
    const player = createPlayer();

    registry.requestSeek(ASSET_ID, 83_000);
    registry.register(ASSET_ID, player);

    expect(player.scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(player.seekFrom).toHaveBeenCalledWith("permalink", 83_000, { play: false });
  });

  it("consumes a pending seek only once", () => {
    const registry = new VideoPlayerRegistry();
    const first = createPlayer();
    const second = createPlayer();

    registry.requestSeek(ASSET_ID, 1000);
    registry.register(ASSET_ID, first);
    registry.register(ASSET_ID, second);

    expect(first.seekFrom).toHaveBeenCalledOnce();
    expect(second.seekFrom).not.toHaveBeenCalled();
  });

  it("drops a pending seek after its time to live", () => {
    const registry = new VideoPlayerRegistry();
    const player = createPlayer();

    registry.requestSeek(ASSET_ID, 1000);
    vi.advanceTimersByTime(PENDING_VIDEO_SEEK_TTL_MS + 1);
    registry.register(ASSET_ID, player);

    expect(player.seekFrom).not.toHaveBeenCalled();
  });

  it("seeks a mounted player immediately as a permalink without playing", () => {
    const registry = new VideoPlayerRegistry();
    const player = createPlayer();

    registry.register(ASSET_ID, player);
    registry.requestSeek(ASSET_ID, 2000);

    expect(player.seekFrom).toHaveBeenCalledWith("permalink", 2000, { play: false });
  });

  it("reports a later play on an already mounted player as a permalink start", () => {
    const registry = new VideoPlayerRegistry();
    const controller = new VideoPlayerController();
    const root = document.createElement("div");
    root.scrollIntoView = vi.fn();
    document.body.append(root);
    registry.register(ASSET_ID, { controller, root });

    registry.requestSeek(ASSET_ID, 2000);
    vi.advanceTimersByTime(60_000);

    expect(controller.startSource(Date.now())).toBe("permalink");
  });

  it("reports a moment chip seek as the start source while it is recent", () => {
    const registry = new VideoPlayerRegistry();
    const controller = new VideoPlayerController();
    const root = document.createElement("div");
    root.scrollIntoView = vi.fn();
    document.body.append(root);
    registry.register(ASSET_ID, { controller, root });

    registry.seekTo(ASSET_ID, 2000, { source: "moment_chip" });

    expect(controller.startSource(Date.now())).toBe("moment_chip");
  });

  it("seeks the player the user interacted with last", () => {
    const registry = new VideoPlayerRegistry();
    const first = createPlayer();
    const second = createPlayer();
    registry.register(ASSET_ID, first);
    registry.register(ASSET_ID, second);

    registry.touch(ASSET_ID, second.root);
    vi.advanceTimersByTime(10);
    registry.touch(ASSET_ID, first.root);

    expect(registry.seekTo(ASSET_ID, 5000, { source: "moment_chip" })).toBe(true);
    expect(first.seekFrom).toHaveBeenCalledWith("moment_chip", 5000, { play: true });
    expect(first.scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "smooth" });
    expect(second.seekFrom).not.toHaveBeenCalled();
  });

  it("falls back to document order when no player was touched", () => {
    const registry = new VideoPlayerRegistry();
    const later = createPlayer();
    const earlier = createPlayer();
    document.body.prepend(earlier.root);
    registry.register(ASSET_ID, later);
    registry.register(ASSET_ID, earlier);

    registry.seekTo(ASSET_ID, 0, { play: false, source: "moment_chip" });

    expect(earlier.seekFrom).toHaveBeenCalledWith("moment_chip", 0, { play: false });
    expect(later.seekFrom).not.toHaveBeenCalled();
  });

  it("scrolls without smooth motion when reduced motion is preferred", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const registry = new VideoPlayerRegistry();
    const player = createPlayer();
    registry.register(ASSET_ID, player);

    expect(registry.scrollTo(ASSET_ID)).toBe(true);
    expect(player.scrollIntoView).toHaveBeenCalledWith({ block: "center", behavior: "auto" });
  });

  it("forgets a player once it unregisters", () => {
    const registry = new VideoPlayerRegistry();
    const kept = createPlayer();
    const removed = createPlayer();
    registry.register(ASSET_ID, kept);
    const unregister = registry.register(ASSET_ID, removed);

    unregister();
    registry.touch(ASSET_ID, removed.root);

    expect(registry.has(ASSET_ID)).toBe(true);
    expect(registry.seekTo(ASSET_ID, 0, { source: "moment_chip" })).toBe(true);
    expect(removed.seekFrom).not.toHaveBeenCalled();
  });

  it("reports an asset as absent after its last player unregisters", () => {
    const registry = new VideoPlayerRegistry();
    const unregister = registry.register(ASSET_ID, createPlayer());

    unregister();

    expect(registry.has(ASSET_ID)).toBe(false);
    expect(registry.seekTo(ASSET_ID, 0, { source: "moment_chip" })).toBe(false);
    expect(registry.scrollTo(ASSET_ID)).toBe(false);
  });

  it("registers from inside an effect without re-running it", () => {
    const registry = new VideoPlayerRegistry();
    const player = createPlayer();
    const registrations = vi.fn();
    const presence = vi.fn();
    const view = $state({ mounted: true });

    const destroy = $effect.root(() => {
      $effect(() => {
        presence(registry.has(ASSET_ID));
      });

      $effect(() => {
        if (!view.mounted) return;

        registrations();
        return registry.register(ASSET_ID, player);
      });
    });

    expect(() => flushSync()).not.toThrow();
    expect(registrations).toHaveBeenCalledOnce();
    expect(presence).toHaveBeenLastCalledWith(true);

    view.mounted = false;
    flushSync();

    expect(presence).toHaveBeenLastCalledWith(false);
    destroy();
  });
});
