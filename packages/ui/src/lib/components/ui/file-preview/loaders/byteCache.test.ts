import type {
  FetchFileBytesOptions,
  FilePreviewUrls,
} from "#lib/components/ui/file-preview/types.js";
import { Deferred, Duration, Effect, Fiber, Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getCachedBytes, loadBytes, peekArtifact, retainArtifact } from "./byteCache.ts";
import { fetchFileBytes } from "./fetchFileBytes.ts";

vi.mock("#lib/components/ui/file-preview/limits.js", async () => {
  const effect = await import("effect");
  return { BYTE_CACHE_BUDGET: 10, ARTIFACT_IDLE_TTL: effect.Duration.seconds(60) };
});

vi.mock("./fetchFileBytes.ts", () => ({ fetchFileBytes: vi.fn() }));

const fetchMock = vi.mocked(fetchFileBytes);

const bytesOf = (length: number) => ({ bytes: new Uint8Array(length), truncated: false });

const respondWith = (length: number) =>
  fetchMock.mockImplementation(() => Effect.succeed(bytesOf(length)));

const load = (inline: string, options: FetchFileBytesOptions = { maxBytes: 100 }) =>
  loadBytes({ inline } satisfies FilePreviewUrls, options);

afterEach(() => {
  fetchMock.mockReset();
  vi.useRealTimers();
});

describe("loadBytes", () => {
  it("shares one fetch between concurrent loads of the same url", async () => {
    const gate = Effect.runSync(Deferred.make<void>());
    fetchMock.mockImplementation(() => Deferred.await(gate).pipe(Effect.as(bytesOf(2))));

    const results = await Effect.runPromise(
      Effect.all(
        [
          load("https://api.test/dedupe"),
          load("https://api.test/dedupe"),
          Deferred.succeed(gate, undefined).pipe(Effect.delay("10 millis")),
        ],
        { concurrency: "unbounded" },
      ),
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(results[0]).toBe(results[1]);
    expect(Option.isSome(getCachedBytes("https://api.test/dedupe"))).toBe(true);
  });

  it("serves later loads from the cache", async () => {
    respondWith(3);

    await Effect.runPromise(load("https://api.test/cached"));
    await Effect.runPromise(load("https://api.test/cached"));

    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("evicts the least recently used entries once the budget is exceeded", async () => {
    respondWith(4);

    await Effect.runPromise(load("https://api.test/lru-a"));
    await Effect.runPromise(load("https://api.test/lru-b"));
    getCachedBytes("https://api.test/lru-a");
    await Effect.runPromise(load("https://api.test/lru-c"));

    expect(Option.isSome(getCachedBytes("https://api.test/lru-a"))).toBe(true);
    expect(Option.isNone(getCachedBytes("https://api.test/lru-b"))).toBe(true);
    expect(Option.isSome(getCachedBytes("https://api.test/lru-c"))).toBe(true);
  });

  it("interrupts the shared fetch once its last waiter leaves", async () => {
    const interrupted = vi.fn();
    fetchMock.mockImplementation(() =>
      Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted))),
    );

    const fiber = Effect.runFork(load("https://api.test/abandoned"));
    await Effect.runPromise(Effect.sleep("5 millis"));
    await Effect.runPromise(Fiber.interrupt(fiber));
    await Effect.runPromise(Effect.sleep("5 millis"));

    expect(interrupted).toHaveBeenCalledOnce();
  });
});

describe("retainArtifact", () => {
  it("shares a retained artifact and releases it after the idle ttl", async () => {
    vi.useFakeTimers();
    const release = vi.fn();
    const acquire = vi.fn(() => ({ id: "document" }));
    const options = { key: "artifact:ttl", acquire: Effect.sync(acquire), release };

    const first = Effect.runSync(retainArtifact(options));
    const second = Effect.runSync(retainArtifact(options));

    expect(acquire).toHaveBeenCalledOnce();
    expect(second.artifact).toBe(first.artifact);

    first.release();
    second.release();
    second.release();
    await vi.advanceTimersByTimeAsync(Duration.toMillis("59 seconds"));

    expect(release).not.toHaveBeenCalled();
    expect(Option.isSome(peekArtifact("artifact:ttl"))).toBe(true);

    await vi.advanceTimersByTimeAsync(Duration.toMillis("2 seconds"));

    expect(release).toHaveBeenCalledExactlyOnceWith(first.artifact);
    expect(Option.isNone(peekArtifact("artifact:ttl"))).toBe(true);
  });

  it("cancels the idle release when the artifact is retained again", async () => {
    vi.useFakeTimers();
    const release = vi.fn();
    const options = { key: "artifact:revived", acquire: Effect.succeed("pdf"), release };

    Effect.runSync(retainArtifact(options)).release();
    await vi.advanceTimersByTimeAsync(Duration.toMillis("30 seconds"));
    const revived = Effect.runSync(retainArtifact(options));
    await vi.advanceTimersByTimeAsync(Duration.toMillis("90 seconds"));

    expect(release).not.toHaveBeenCalled();
    expect(revived.artifact).toBe("pdf");
  });
});
