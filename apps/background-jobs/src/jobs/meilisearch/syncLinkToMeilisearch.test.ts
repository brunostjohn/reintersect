import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchError, MeilisearchWaitForTaskCause } from "@reintersect/effect/errors";
import { MeilisearchService, WebPages } from "@reintersect/effect/services";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { backendUrl } from "@reintersect/effect/utils";
import { ConfigProvider, Effect, Exit, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { linkDocumentId } from "./linkDocuments";
import { syncLinkToMeilisearch } from "./syncLinkToMeilisearch";

const SHARED_AT = new Date("2026-09-20T10:00:00.000Z");
const REFERENCE = { externalRef: "web:example.com/launch", organizationId: "org-1" };

const LINK_RECORD = {
  description: "How the launch went.",
  externalRef: REFERENCE.externalRef,
  id: "resource-1",
  occurrences: [
    {
      agentConversation: null,
      authorMemberId: "member-poster",
      createdAt: SHARED_AT,
      post: { teamId: "team-1" },
      reply: null,
      sourceKind: "post",
      teamBookmark: null,
    },
  ],
  organizationId: "org-1",
  title: "Launch notes",
  url: "https://example.com/launch",
  webPage: {
    canonicalUrl: null,
    description: "How the launch went.",
    finalUrl: null,
    id: "page-1",
    imageKey: "web/images/page-1.jpg",
    normalizedUrl: "https://example.com/launch",
    publishedAt: null,
    seedPublishedAt: null,
    siteName: "Example",
    title: "Launch notes",
  },
  webPageId: "page-1",
};

const makeDependencies = (found: unknown) => {
  const prisma = Layer.succeed(PrismaService, {
    connectorResource: { findFirst: vi.fn(() => Effect.succeed(found)) },
    webPageContent: { findUnique: vi.fn(() => Effect.succeed(null)) },
  } as never);

  return Layer.merge(prisma, WebPages.Default.pipe(Layer.provide(prisma)));
};

const vectorEmbeddingError = new MeilisearchError({
  cause: new MeilisearchWaitForTaskCause({
    errorCode: Option.some("vector_embedding_error"),
    message: "Meilisearch task 0 finished with status failed",
    originalError: Option.none(),
    taskStatus: Option.some("failed"),
    taskUid: 0,
  }),
});

const FirstWaitFailsLayer = Layer.effect(
  MeilisearchService,
  Effect.gen(function* () {
    const meilisearch = yield* MeilisearchService;
    const waits = yield* Ref.make(0);

    return MeilisearchService.make({
      ...meilisearch,
      waitForTask: (taskUid, timeout) =>
        Ref.getAndUpdate(waits, (count) => count + 1).pipe(
          Effect.flatMap((count) =>
            count === 0
              ? Effect.fail(vectorEmbeddingError)
              : meilisearch.waitForTask(taskUid, timeout),
          ),
        ),
    });
  }),
).pipe(Layer.provideMerge(MeilisearchTestLayer));

const inProduction = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["APP_STAGE", "production"],
      ["ASSET_THUMBNAIL_SIGNING_SECRET", "thumbnail-secret"],
    ]),
  ),
);

const inDevelopment = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

describe("syncLinkToMeilisearch", () => {
  it.effect("deletes the document when the record is no longer indexable", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncLinkToMeilisearch(REFERENCE);

      const links = yield* meilisearch.getLinks;
      expect(links.deleted).toEqual([linkDocumentId(REFERENCE)]);
      expect(links.added).toEqual([]);
    }).pipe(
      inDevelopment,
      Effect.provide(Layer.merge(makeDependencies(null), MeilisearchTestLayer)),
    ),
  );

  it.effect("indexes a shared, crawled link", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncLinkToMeilisearch(REFERENCE);

      const links = yield* meilisearch.getLinks;
      expect(links.added).toEqual([
        expect.objectContaining({
          circleIds: ["team-1"],
          id: linkDocumentId(REFERENCE),
          memberIds: ["member-poster"],
          title: "Launch notes",
        }),
      ]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0]);
    }).pipe(
      inDevelopment,
      Effect.provide(Layer.merge(makeDependencies(LINK_RECORD), MeilisearchTestLayer)),
    ),
  );

  it.effect("retries without the thumbnail after a vector embedding failure", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncLinkToMeilisearch(REFERENCE);

      const [first, second] = (yield* meilisearch.getLinks).added;
      expect(first?.thumbnailUrl).toContain(`${backendUrl}/link/thumb/page-1/`);
      expect(second).toMatchObject({ id: linkDocumentId(REFERENCE) });
      expect(second).not.toHaveProperty("thumbnailUrl");
    }).pipe(
      inProduction,
      Effect.provide(Layer.merge(makeDependencies(LINK_RECORD), FirstWaitFailsLayer)),
    ),
  );

  it.effect("fails the sync when a document without a thumbnail cannot be embedded", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(syncLinkToMeilisearch(REFERENCE));

      expect(exit).toEqual(Exit.fail(vectorEmbeddingError));
    }).pipe(
      inDevelopment,
      Effect.provide(Layer.merge(makeDependencies(LINK_RECORD), FirstWaitFailsLayer)),
    ),
  );
});
