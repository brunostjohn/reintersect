import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Duration, Effect, Fiber } from "effect";
import { afterEach, vi } from "vitest";
import { MeilisearchTest, MeilisearchTestLayer } from "#testFixtures/meilisearch";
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

const documentsResponse = (documentIds: ReadonlyArray<string>, offset: number, total: number) =>
  new Response(
    JSON.stringify({
      results: documentIds.map((id) => ({ id })),
      offset,
      limit: 1000,
      total,
    }),
    {
      headers: { "content-type": "application/json" },
      status: 200,
    },
  );

const searchResponse = () =>
  new Response(
    JSON.stringify({
      hits: [
        {
          id: "post-1",
          _formatted: { contentWithoutMarkdown: "Matched launch excerpt" },
          _federation: {
            indexUid: "posts",
            queriesPosition: 0,
            weightedRankingScore: 0.91,
          },
        },
      ],
      estimatedTotalHits: 1,
      limit: 20,
      offset: 0,
      processingTimeMs: 1,
      query: "launch",
    }),
    {
      headers: { "content-type": "application/json" },
      status: 200,
    },
  );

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

  it("honors a caller-owned task timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof globalThis.fetch>().mockResolvedValue(taskResponse("enqueued")),
    );

    const exit = await Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;

      yield* meilisearch.waitForTask(42, Duration.millis(1));
    }).pipe(
      Effect.exit,
      Effect.provide(MeilisearchService.Default),
      Effect.withConfigProvider(TestConfigProvider),
      Effect.runPromise,
    );

    expect(exit).toMatchObject({
      _tag: "Failure",
      cause: {
        _tag: "Fail",
        error: {
          _tag: "MeilisearchError",
          cause: {
            _tag: "MeilisearchWaitForTaskCause",
            message: "Timed out waiting for Meilisearch task 42",
          },
        },
      },
    });
  });
});

describe("MeilisearchService.listDocumentIdsPage", () => {
  it.effect("loads one bounded document-ID page at the requested offset", () => {
    const pageIds = ["post-1000", "post-1001"];
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(documentsResponse(pageIds, 1000, 1002));
    vi.stubGlobal("fetch", fetch);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;

      const page = yield* meilisearch.posts.listDocumentIdsPage(1000);

      expect(page).toEqual({ ids: pageIds, limit: 1000, offset: 1000, total: 1002 });
      expect(fetch).toHaveBeenCalledOnce();

      const url = new URL(String(fetch.mock.calls[0]?.[0]));
      expect(url.searchParams.get("fields")).toBe("id");
      expect(url.searchParams.get("limit")).toBe("1000");
      expect(url.searchParams.get("offset")).toBe("1000");
    }).pipe(
      Effect.provide(MeilisearchService.Default),
      Effect.withConfigProvider(TestConfigProvider),
    );
  });

  it.effect("returns a typed operation error when a page cannot be loaded", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error("offline")),
    );

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;

      const exit = yield* meilisearch.posts.listDocumentIdsPage(0).pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: {
          _tag: "Fail",
          error: {
            _tag: "MeilisearchError",
            cause: {
              _tag: "MeilisearchListDocumentIdsCause",
              message: "Failed to list document IDs from index posts",
              originalError: { _tag: "Some" },
            },
          },
        },
      });
    }).pipe(
      Effect.provide(MeilisearchService.Default),
      Effect.withConfigProvider(TestConfigProvider),
    );
  });
});

describe("MeilisearchService.federatedSearch", () => {
  it.effect("runs one federated multi-index search", () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(searchResponse());
    vi.stubGlobal("fetch", fetch);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;

      const response = yield* meilisearch.federatedSearch<{ id: string }>({
        federation: { limit: 20, offset: 0 },
        queries: [{ indexUid: "posts", q: "launch" }],
      });

      expect(response.hits).toMatchObject([
        {
          id: "post-1",
          _formatted: { contentWithoutMarkdown: "Matched launch excerpt" },
          _federation: {
            indexUid: "posts",
            queriesPosition: 0,
            weightedRankingScore: 0.91,
          },
        },
      ]);
      expect(fetch).toHaveBeenCalledOnce();

      const [request] = fetch.mock.calls;
      expect(new URL(String(request?.[0])).pathname).toBe("/multi-search");
      expect(JSON.parse(String(request?.[1]?.body))).toEqual({
        federation: { limit: 20, offset: 0 },
        queries: [{ indexUid: "posts", q: "launch" }],
      });
    }).pipe(
      Effect.provide(MeilisearchService.Default),
      Effect.withConfigProvider(TestConfigProvider),
    );
  });

  it.effect("returns a typed search error", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof globalThis.fetch>().mockRejectedValue(new Error("offline")),
    );

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;

      const exit = yield* meilisearch
        .federatedSearch({
          federation: { limit: 20 },
          queries: [{ indexUid: "posts", q: "launch" }],
        })
        .pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: {
          _tag: "Fail",
          error: {
            _tag: "MeilisearchError",
            cause: {
              _tag: "MeilisearchSearchCause",
              message: "Failed to search Meilisearch indexes",
              originalError: { _tag: "Some" },
            },
          },
        },
      });
    }).pipe(
      Effect.provide(MeilisearchService.Default),
      Effect.withConfigProvider(TestConfigProvider),
    );
  });
});

describe("MeilisearchTestLayer.listDocumentIdsPage", () => {
  it.effect("allows tests to page seeded IDs and tracks ID deletions", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchService;
      const test = yield* MeilisearchTest;

      yield* test.setDocumentIds("posts", ["post-live", "post-orphan"]);
      yield* meilisearch.posts.deleteDocuments(["post-orphan"]);

      expect(yield* meilisearch.posts.listDocumentIdsPage(0)).toMatchObject({
        ids: ["post-live"],
        total: 1,
      });
      expect(yield* test.getDocumentIds("posts")).toEqual(["post-live"]);
    }).pipe(Effect.provide(MeilisearchTestLayer), Effect.orDie),
  );
});
