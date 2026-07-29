import { ConfigProvider, Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MeilisearchService } from "./meilisearch";

const TestConfigProvider = ConfigProvider.fromMap(
  new Map([
    ["APP_STAGE", "local-dev"],
    ["MEILISEARCH_URL", "https://meilisearch.test"],
  ]),
);

const task = (status: "enqueued" | "succeeded") => ({
  uid: 42,
  indexUid: "posts",
  status,
  type: "documentAdditionOrUpdate",
  enqueuedAt: "2026-07-28T00:00:00.000Z",
  batchUid: null,
  canceledBy: null,
  duration: status === "succeeded" ? "PT0S" : null,
  error: null,
  finishedAt: status === "succeeded" ? "2026-07-28T00:00:00.100Z" : null,
  startedAt: status === "succeeded" ? "2026-07-28T00:00:00.050Z" : null,
});

const taskResponse = (status: "enqueued" | "succeeded") =>
  new Response(JSON.stringify(task(status)), {
    headers: { "content-type": "application/json" },
    status: 200,
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("MeilisearchService.waitForTask", () => {
  it("polls until the task succeeds", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(taskResponse("enqueued"))
      .mockResolvedValueOnce(taskResponse("succeeded"));
    vi.stubGlobal("fetch", fetch);

    await Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;
      yield* meilisearch.waitForTask(42);
    }).pipe(
      Effect.provide(MeilisearchService.Default),
      Effect.withConfigProvider(TestConfigProvider),
      Effect.runPromise,
    );

    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("aborts an in-flight request when interrupted", async () => {
    const signalStarted = Promise.withResolvers<AbortSignal>();
    const fetchRequest = (_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        if (!init?.signal) throw new Error("Expected an abort signal");

        const requestSignal = init.signal;
        requestSignal.addEventListener("abort", () => reject(requestSignal.reason));
        signalStarted.resolve(requestSignal);
      });

    vi.stubGlobal("fetch", vi.fn(fetchRequest));

    await Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;
      const fiber = yield* meilisearch.waitForTask(42).pipe(Effect.fork);

      const requestSignal = yield* Effect.promise(() => signalStarted.promise);
      yield* Fiber.interruptFork(fiber);
      yield* Effect.sleep("10 millis");

      expect(requestSignal.aborted).toBe(true);
    }).pipe(
      Effect.provide(MeilisearchService.Default),
      Effect.withConfigProvider(TestConfigProvider),
      Effect.runPromise,
    );
  });
});
