import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VideoController } from "./videoController.svelte.ts";

class FakeMedia extends EventTarget {
  currentTime = 0;
  duration = Number.NaN;
  paused = true;
  ended = false;
  seeking = false;
  readyState = 0;
  play = vi.fn(() => {
    this.paused = false;
    this.dispatchEvent(new Event("play"));
    return Promise.resolve();
  });
  pause = vi.fn(() => {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  });

  emit(type: string) {
    this.dispatchEvent(new Event(type));
  }

  loadMetadata(durationSeconds: number) {
    this.duration = durationSeconds;
    this.readyState = 1;
    this.emit("loadedmetadata");
  }
}

const frames = new Map<number, FrameRequestCallback>();

const flushFrames = () => {
  const pending = [...frames.values()];
  frames.clear();
  for (const callback of pending) callback(0);
};

const attach = (controller: VideoController, media: EventTarget) =>
  controller.attach(media as unknown as HTMLVideoElement) ?? (() => {});

const muxVideoElement = () =>
  Object.assign(document.createElement("mux-video"), {
    currentTime: 0,
    duration: 30,
    paused: true,
    ended: false,
    seeking: false,
    readyState: 4,
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
  });

describe("VideoController", () => {
  beforeEach(() => {
    frames.clear();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const id = frames.size + 1;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("constructs without a DOM element", () => {
    const controller = new VideoController();

    expect(controller.root).toBeNull();
    expect(controller.ready).toBe(false);
    expect(controller.paused).toBe(true);
    expect(controller.currentTimeMs).toBe(0);
  });

  it("tracks element state while attached and stops after detach", () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    const detach = attach(controller, media);

    expect(controller.root).toBe(media);

    media.loadMetadata(12.5);
    expect(controller.ready).toBe(true);
    expect(controller.durationMs).toBe(12_500);

    media.paused = false;
    media.emit("play");
    expect(controller.paused).toBe(false);
    media.emit("seeking");
    expect(controller.seeking).toBe(true);
    media.emit("seeked");
    expect(controller.seeking).toBe(false);
    media.emit("ended");
    expect(controller.ended).toBe(true);
    expect(controller.paused).toBe(true);

    detach();
    expect(controller.root).toBeNull();
    expect(controller.ready).toBe(false);

    media.emit("play");
    expect(controller.paused).toBe(true);
  });

  it("resyncs ended and paused when scrubbing back after the end", () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    const detach = attach(controller, media);
    media.loadMetadata(30);

    media.ended = true;
    media.paused = true;
    media.emit("ended");
    expect(controller.ended).toBe(true);

    media.currentTime = 5;
    media.ended = false;
    media.emit("seeking");
    media.emit("seeked");

    expect(controller.ended).toBe(false);
    expect(controller.paused).toBe(true);
    expect(controller.currentTimeMs).toBe(5000);
    detach();
  });

  it("writes currentTimeMs at most once per animation frame", () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    const detach = attach(controller, media);

    media.currentTime = 1;
    media.emit("timeupdate");
    media.currentTime = 1.25;
    media.emit("timeupdate");

    expect(frames.size).toBe(1);
    expect(controller.currentTimeMs).toBe(0);

    flushFrames();
    expect(controller.currentTimeMs).toBe(1250);

    media.currentTime = 2;
    media.emit("timeupdate");
    detach();
    expect(frames.size).toBe(0);
  });

  it("queues a seek until metadata loads", () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    controller.seekTo(4200, { play: true });
    const detach = attach(controller, media);

    expect(media.currentTime).toBe(0);
    expect(media.play).not.toHaveBeenCalled();

    media.loadMetadata(30);
    expect(media.currentTime).toBe(4.2);
    expect(controller.currentTimeMs).toBe(4200);
    expect(media.play).toHaveBeenCalledOnce();

    controller.seekTo(1000);
    expect(media.currentTime).toBe(1);
    expect(media.play).toHaveBeenCalledOnce();
    detach();
  });

  it("resolves false when autoplay is not allowed", async () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    media.play.mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"));
    const detach = attach(controller, media);

    await expect(controller.play()).resolves.toBe(false);
    await expect(controller.play()).resolves.toBe(true);
    detach();
  });

  it("rethrows unexpected play failures", async () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    media.play.mockRejectedValueOnce(new DOMException("broken", "NotSupportedError"));
    const detach = attach(controller, media);

    await expect(controller.play()).rejects.toThrow("broken");
    detach();
  });

  it("toggles between play and pause", async () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    const detach = attach(controller, media);

    await expect(controller.toggle()).resolves.toBe(true);
    expect(controller.paused).toBe(false);
    await expect(controller.toggle()).resolves.toBe(false);
    expect(media.pause).toHaveBeenCalledOnce();
    detach();
  });

  it("fires onFirstPlay once per instance", () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    const first = vi.fn();
    const removed = vi.fn();
    controller.onFirstPlay(first);
    controller.onFirstPlay(removed)();
    const detach = attach(controller, media);

    media.emit("play");
    media.emit("pause");
    media.emit("play");
    detach();
    attach(controller, media);
    media.emit("play");

    expect(first).toHaveBeenCalledOnce();
    expect(removed).not.toHaveBeenCalled();
  });

  it("exposes the attached element through media even when it is a custom media element", () => {
    const controller = new VideoController();
    const media = muxVideoElement();
    const detach = attach(controller, media);

    expect(controller.media).toBe(media);
    expect(controller.media?.readyState).toBe(4);

    detach();
    expect(controller.media).toBeNull();
  });

  it("attaches from inside an effect without re-running it", () => {
    const controller = new VideoController();
    const media = new FakeMedia();
    const attachments = vi.fn();
    const view = $state({ mounted: true });
    media.readyState = 1;
    controller.seekTo(4000);

    const destroy = $effect.root(() => {
      $effect(() => {
        if (!view.mounted) return;

        attachments();
        return attach(controller, media);
      });
    });

    expect(() => flushSync()).not.toThrow();
    expect(attachments).toHaveBeenCalledOnce();
    expect(controller.ready).toBe(true);
    expect(controller.currentTimeMs).toBe(4000);

    view.mounted = false;
    flushSync();

    expect(controller.root).toBeNull();
    destroy();
  });
});
