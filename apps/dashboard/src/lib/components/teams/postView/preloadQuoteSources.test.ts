import { afterEach, expect, it, vi } from "vitest";
import { preloadQuoteSources } from "./preloadQuoteSources";

afterEach(() => {
  vi.useRealTimers();
});

it("releases loaded and stalled quote preloads exactly once", async () => {
  vi.useFakeTimers();
  const loaded = Promise.withResolvers<void>();
  const stalled = Promise.withResolvers<void>();
  const cleanups = [vi.fn(), vi.fn()];
  const preload = vi
    .fn()
    .mockReturnValueOnce({ complete: loaded.promise, cleanup: cleanups[0] })
    .mockReturnValueOnce({ complete: stalled.promise, cleanup: cleanups[1] });

  const stop = preloadQuoteSources(
    [
      { kind: "reply", id: "reply-1" },
      { kind: "video", id: "video-1", timeMs: 0, label: "Video" },
      {
        kind: "call",
        id: "call-1",
        postId: "post-1",
        fromSeq: 1,
        toSeq: 1,
        startMs: 0,
        spokenAt: 1,
      },
      {
        kind: "callMessage",
        id: "message-1",
        callId: "call-1",
        postId: "post-1",
        teamSlug: "eng",
        authorName: "Ada",
        sentAt: 1,
      },
      { kind: "post", id: "post-1" },
    ],
    preload,
  );
  expect(preload).toHaveBeenCalledTimes(2);

  loaded.resolve();
  await loaded.promise;
  await Promise.resolve();
  expect(cleanups[0]).toHaveBeenCalledOnce();
  expect(cleanups[1]).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(10_000);
  expect(cleanups[1]).toHaveBeenCalledOnce();

  stop?.();
  stalled.resolve();
  await stalled.promise;
  await Promise.resolve();
  expect(cleanups[0]).toHaveBeenCalledOnce();
  expect(cleanups[1]).toHaveBeenCalledOnce();
});
