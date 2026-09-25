import type { PostsIndexDocument } from "@reintersect/effect/types";
import type { ReindexDocumentsPage } from "./reindexPage";
import { describe, expect, it } from "@effect/vitest";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { Array, Duration, Effect, Equal, Exit, Option, Schema } from "effect";
import { vi } from "vitest";
import { rebuildMeilisearchIndex } from "./rebuildMeilisearchIndex";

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
    }).pipe(Effect.provide(MeilisearchTestLayer)),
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
    }).pipe(Effect.provide(MeilisearchTestLayer)),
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
    }).pipe(Effect.provide(MeilisearchTestLayer)),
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
    }).pipe(Effect.provide(MeilisearchTestLayer)),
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
    }).pipe(Effect.provide(MeilisearchTestLayer)),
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
    }).pipe(Effect.provide(MeilisearchTestLayer)),
  );
});
