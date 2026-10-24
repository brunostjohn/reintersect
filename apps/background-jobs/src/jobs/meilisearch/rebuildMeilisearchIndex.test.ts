import type { PostsIndexDocument } from "@reintersect/effect/types";
import type { ReindexDocumentsPage } from "./reindexPage";
import { KeyValueStore } from "@effect/platform";
import { SystemError } from "@effect/platform/Error";
import { describe, expect, it } from "@effect/vitest";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import {
  Array,
  Duration,
  Effect,
  Equal,
  Exit,
  Layer,
  Option,
  Ref,
  Schema,
  TestClock,
} from "effect";
import { vi } from "vitest";
import { CurrentQueuedJob } from "#lib/jobs/index";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";
import { REINDEX_PROGRESS_MAX_AGE } from "./reindexProgress";

const makePostDocument = (id: string): PostsIndexDocument => ({
  author: "member-1",
  authorName: "Ada Lovelace",
  authorKind: "member",
  appConversation: false,
  promoted: false,
  betterTitle: "",
  circle: "circle-1",
  content: {},
  contentMarkdown: "Content",
  contentWithoutMarkdown: "Content",
  createdAt: 1,
  id,
  orgId: "org-1",
  summary: "",
  summaryWithoutMarkdown: "",
  teamId: "circle-1",
  title: {},
  titleMarkdown: "Title",
  titleWithoutMarkdown: "Title",
});

const page = ({
  documents,
  nextCursor = Option.none<string>(),
  skipped = [],
}: Partial<ReindexDocumentsPage<PostsIndexDocument>> & {
  readonly documents: ReadonlyArray<PostsIndexDocument>;
}): ReindexDocumentsPage<PostsIndexDocument> => ({
  documents,
  nextCursor,
  skipped,
});

class PageLoadError extends Schema.TaggedError<PageLoadError>()("PageLoadError", {
  message: Schema.String,
}) {}

class LiveIdsLoadError extends Schema.TaggedError<LiveIdsLoadError>()("LiveIdsLoadError", {
  message: Schema.String,
}) {}

const TestLayer = Layer.merge(MeilisearchTestLayer, KeyValueStore.layerMemory);

const QUEUED_JOB = { id: "reindex-job-1" };

const storeFailure = (method: string) =>
  Effect.fail(new SystemError({ method, module: "KeyValueStore", reason: "Unknown" }));

const FailingKeyValueStoreLayer = Layer.succeed(
  KeyValueStore.KeyValueStore,
  KeyValueStore.make({
    clear: storeFailure("clear"),
    get: () => storeFailure("get"),
    getUint8Array: () => storeFailure("getUint8Array"),
    remove: () => storeFailure("remove"),
    set: () => storeFailure("set"),
    size: storeFailure("size"),
  }),
);

const firstPostsPage = page({
  documents: [makePostDocument("post-1")],
  nextCursor: Option.some("post-1"),
});

const secondPostsPage = page({ documents: [makePostDocument("post-2")] });

const loadPostsPage = (cursor: Option.Option<string>) =>
  Effect.succeed(Option.isNone(cursor) ? firstPostsPage : secondPostsPage);

const failSecondPostsPage = (cursor: Option.Option<string>) =>
  Effect.if(Option.isNone(cursor), {
    onFalse: () => Effect.fail(new PageLoadError({ message: "database unavailable" })),
    onTrue: () => Effect.succeed(firstPostsPage),
  });

describe("rebuildMeilisearchIndex", () => {
  it.effect("indexes pages, waits for tasks, and removes orphaned documents", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;
      const firstPage = page({
        documents: [makePostDocument("post-1")],
        nextCursor: Option.some("post-1"),
      });
      const secondPage = page({ documents: [makePostDocument("post-2")] });
      const loadPage = vi.fn((cursor: Option.Option<string>) =>
        Effect.succeed(Option.isNone(cursor) ? firstPage : secondPage),
      );

      yield* fixture.setDocumentIds("posts", ["post-1", "post-2", "post-orphan"]);
      const summary = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) =>
          Effect.succeed(Array.filter(ids, (id) => id !== "post-orphan")),
        loadPage,
        selectIndex: ({ posts }) => posts,
      });

      expect((yield* fixture.getPosts).added).toEqual([
        makePostDocument("post-1"),
        makePostDocument("post-2"),
      ]);
      expect((yield* fixture.getPosts).deleted).toEqual(["post-orphan"]);
      expect(yield* fixture.getWaitedTaskUids).toEqual([0, 0, 0]);
      const waitedTaskTimeouts = yield* fixture.getWaitedTaskTimeouts;
      expect(waitedTaskTimeouts).toEqual([
        Duration.minutes(10),
        Duration.minutes(10),
        Duration.minutes(10),
      ]);
      expect(summary).toMatchObject({
        index: "posts",
        indexedCount: 2,
        orphansRemovedCount: 1,
        skippedCount: 0,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("reconciles IDs in bounded pages instead of retaining the full index", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;
      const documentIds = Array.makeBy(1002, (index) => `post-${index}`);
      const orphanId = "post-1001";
      const loadLiveDocumentIds = vi.fn((ids: ReadonlyArray<string>) =>
        Effect.succeed(Array.filter(ids, (id) => id !== orphanId)),
      );

      yield* fixture.setDocumentIds("posts", documentIds);
      yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds,
        loadPage: () => Effect.succeed(page({ documents: [] })),
        selectIndex: ({ posts }) => posts,
      });

      expect(loadLiveDocumentIds).toHaveBeenCalledTimes(2);
      expect(loadLiveDocumentIds.mock.calls.map(([ids]) => ids.length)).toEqual(
        expect.arrayContaining([2, 1000]),
      );
      expect((yield* fixture.getPosts).deleted).toEqual([orphanId]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("does not send a delete task when there are no orphans", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;
      const document = makePostDocument("post-1");

      yield* fixture.setDocumentIds("posts", [document.id]);
      yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: () => Effect.succeed(page({ documents: [document] })),
        selectIndex: ({ posts }) => posts,
      });

      expect((yield* fixture.getPosts).deleted).toEqual([]);
      expect(yield* fixture.getWaitedTaskUids).toEqual([0]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps skipped rows live while reporting a successful run", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;
      const document = makePostDocument("post-good");

      yield* fixture.setDocumentIds("posts", [document.id, "post-bad", "post-orphan"]);
      const summary = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) =>
          Effect.succeed(Array.filter(ids, (id) => id !== "post-orphan")),
        loadPage: () =>
          Effect.succeed(
            page({
              documents: [document],
              skipped: [{ errorTag: "MarkdownConvertError", id: "post-bad" }],
            }),
          ),
        selectIndex: ({ posts }) => posts,
      });

      expect((yield* fixture.getPosts).deleted).toEqual(["post-orphan"]);
      expect(yield* fixture.getDocumentIds("posts")).toEqual(
        expect.arrayContaining([document.id, "post-bad"]),
      );
      expect(summary).toMatchObject({ indexedCount: 1, skippedCount: 1 });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("preserves page-level failures for BullMQ retry handling", () =>
    Effect.gen(function* () {
      const expected = new PageLoadError({ message: "database unavailable" });

      const exit = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: () => Effect.fail(expected),
        selectIndex: ({ posts }) => posts,
      }).pipe(
        Effect.catchTag("PageLoadError", (error) => Effect.fail(error)),
        Effect.exit,
      );

      expect(Equal.equals(exit, Exit.fail(expected))).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("preserves live-ID failures for BullMQ retry handling", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;
      const expected = new LiveIdsLoadError({ message: "database unavailable" });

      yield* fixture.setDocumentIds("posts", ["post-1"]);
      const exit = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: () => Effect.fail(expected),
        loadPage: () => Effect.succeed(page({ documents: [] })),
        selectIndex: ({ posts }) => posts,
      }).pipe(
        Effect.catchTag("LiveIdsLoadError", (error) => Effect.fail(error)),
        Effect.exit,
      );

      expect(Equal.equals(exit, Exit.fail(expected))).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "resumes from the saved cursor after a failed page without rewriting earlier pages",
    () =>
      Effect.gen(function* () {
        const fixture = yield* MeilisearchTest;
        const resumedLoadPage = vi.fn(loadPostsPage);

        const failed = yield* rebuildMeilisearchIndex({
          indexName: "posts",
          loadLiveDocumentIds: (ids) => Effect.succeed(ids),
          loadPage: failSecondPostsPage,
          selectIndex: ({ posts }) => posts,
        }).pipe(Effect.exit);
        const summary = yield* rebuildMeilisearchIndex({
          indexName: "posts",
          loadLiveDocumentIds: (ids) => Effect.succeed(ids),
          loadPage: resumedLoadPage,
          selectIndex: ({ posts }) => posts,
        });

        expect(Exit.isFailure(failed)).toBe(true);
        expect(resumedLoadPage).toHaveBeenCalledTimes(1);
        expect(Equal.equals(resumedLoadPage.mock.calls[0]?.[0], Option.some("post-1"))).toBe(true);
        expect((yield* fixture.getPosts).added).toEqual([
          makePostDocument("post-1"),
          makePostDocument("post-2"),
        ]);
        expect(summary).toMatchObject({ indexedCount: 2, skippedCount: 0 });
      }).pipe(Effect.provideService(CurrentQueuedJob, QUEUED_JOB), Effect.provide(TestLayer)),
  );

  it.effect("saves progress after each page and clears it once the run completes", () =>
    Effect.gen(function* () {
      const kv = yield* KeyValueStore.KeyValueStore;
      const storedEntryCounts = yield* Ref.make(Array.empty<number>());

      yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: (cursor: Option.Option<string>) =>
          kv.size.pipe(
            Effect.tap((size) => Ref.update(storedEntryCounts, Array.append(size))),
            Effect.zipRight(loadPostsPage(cursor)),
          ),
        selectIndex: ({ posts }) => posts,
      });

      expect(yield* Ref.get(storedEntryCounts)).toEqual([0, 1]);
      expect(yield* kv.isEmpty).toBe(true);
    }).pipe(Effect.provideService(CurrentQueuedJob, QUEUED_JOB), Effect.provide(TestLayer)),
  );

  it.effect("starts fresh when the saved progress is older than six hours", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;
      const rerunLoadPage = vi.fn(loadPostsPage);

      yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: failSecondPostsPage,
        selectIndex: ({ posts }) => posts,
      }).pipe(Effect.exit);
      yield* TestClock.adjust(Duration.sum(REINDEX_PROGRESS_MAX_AGE, Duration.millis(1)));
      const summary = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: rerunLoadPage,
        selectIndex: ({ posts }) => posts,
      });

      expect(rerunLoadPage).toHaveBeenCalledTimes(2);
      expect(Equal.equals(rerunLoadPage.mock.calls[0]?.[0], Option.none())).toBe(true);
      expect((yield* fixture.getPosts).added).toEqual([
        makePostDocument("post-1"),
        makePostDocument("post-1"),
        makePostDocument("post-2"),
      ]);
      expect(summary).toMatchObject({ indexedCount: 2, skippedCount: 0 });
    }).pipe(Effect.provideService(CurrentQueuedJob, QUEUED_JOB), Effect.provide(TestLayer)),
  );

  it.effect("starts fresh when a different queued job saved the progress", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;
      const nextJobLoadPage = vi.fn(loadPostsPage);

      yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: failSecondPostsPage,
        selectIndex: ({ posts }) => posts,
      }).pipe(Effect.provideService(CurrentQueuedJob, QUEUED_JOB), Effect.exit);
      const summary = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: nextJobLoadPage,
        selectIndex: ({ posts }) => posts,
      }).pipe(Effect.provideService(CurrentQueuedJob, { id: "reindex-job-2" }));

      expect(nextJobLoadPage).toHaveBeenCalledTimes(2);
      expect(Equal.equals(nextJobLoadPage.mock.calls[0]?.[0], Option.none())).toBe(true);
      expect((yield* fixture.getPosts).added).toEqual([
        makePostDocument("post-1"),
        makePostDocument("post-1"),
        makePostDocument("post-2"),
      ]);
      expect(summary).toMatchObject({ indexedCount: 2, skippedCount: 0 });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("never resumes or saves progress without a queued job", () =>
    Effect.gen(function* () {
      const kv = yield* KeyValueStore.KeyValueStore;
      const unqueuedLoadPage = vi.fn(loadPostsPage);

      const unqueuedFailure = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: failSecondPostsPage,
        selectIndex: ({ posts }) => posts,
      }).pipe(Effect.exit);
      const storedAfterUnqueuedFailure = yield* kv.size;
      yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: failSecondPostsPage,
        selectIndex: ({ posts }) => posts,
      }).pipe(Effect.provideService(CurrentQueuedJob, QUEUED_JOB), Effect.exit);
      const storedAfterQueuedFailure = yield* kv.size;
      yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: unqueuedLoadPage,
        selectIndex: ({ posts }) => posts,
      });

      expect(Exit.isFailure(unqueuedFailure)).toBe(true);
      expect(storedAfterUnqueuedFailure).toBe(0);
      expect(storedAfterQueuedFailure).toBe(1);
      expect(unqueuedLoadPage).toHaveBeenCalledTimes(2);
      expect(Equal.equals(unqueuedLoadPage.mock.calls[0]?.[0], Option.none())).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips straight to orphan removal when every page was already written", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;
      const document = makePostDocument("post-1");
      const resumedLoadPage = vi.fn(() => Effect.succeed(page({ documents: [document] })));

      yield* fixture.setDocumentIds("posts", [document.id, "post-orphan"]);
      const failed = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: () =>
          Effect.fail(new LiveIdsLoadError({ message: "database unavailable" })),
        loadPage: () =>
          Effect.succeed(
            page({
              documents: [document],
              skipped: [{ errorTag: "MarkdownConvertError", id: "post-bad" }],
            }),
          ),
        selectIndex: ({ posts }) => posts,
      }).pipe(Effect.exit);
      const summary = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) =>
          Effect.succeed(Array.filter(ids, (id) => id !== "post-orphan")),
        loadPage: resumedLoadPage,
        selectIndex: ({ posts }) => posts,
      });

      expect(Exit.isFailure(failed)).toBe(true);
      expect(resumedLoadPage).not.toHaveBeenCalled();
      expect((yield* fixture.getPosts).added).toEqual([document]);
      expect((yield* fixture.getPosts).deleted).toEqual(["post-orphan"]);
      expect(summary).toMatchObject({ indexedCount: 1, orphansRemovedCount: 1, skippedCount: 1 });
    }).pipe(Effect.provideService(CurrentQueuedJob, QUEUED_JOB), Effect.provide(TestLayer)),
  );

  it.effect("keeps reindexing when progress storage fails", () =>
    Effect.gen(function* () {
      const fixture = yield* MeilisearchTest;

      const summary = yield* rebuildMeilisearchIndex({
        indexName: "posts",
        loadLiveDocumentIds: (ids) => Effect.succeed(ids),
        loadPage: loadPostsPage,
        selectIndex: ({ posts }) => posts,
      });

      expect((yield* fixture.getPosts).added).toEqual([
        makePostDocument("post-1"),
        makePostDocument("post-2"),
      ]);
      expect(summary).toMatchObject({ indexedCount: 2, skippedCount: 0 });
    }).pipe(
      Effect.provideService(CurrentQueuedJob, QUEUED_JOB),
      Effect.provide(Layer.merge(MeilisearchTestLayer, FailingKeyValueStoreLayer)),
    ),
  );
});
