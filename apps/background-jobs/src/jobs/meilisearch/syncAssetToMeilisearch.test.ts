import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchError, MeilisearchWaitForTaskCause } from "@reintersect/effect/errors";
import { MeilisearchService } from "@reintersect/effect/services";
import {
  AiObservabilityTestLayer,
  MeilisearchTest,
  MeilisearchTestLayer,
  S3TestLayer,
} from "@reintersect/effect/test";
import { backendUrl } from "@reintersect/effect/utils";
import { ConfigProvider, Effect, Exit, Layer, Option, Ref } from "effect";
import { vi } from "vitest";
import { DocumentSummaryScheduler } from "#services/documentSummaryScheduling";
import { syncAssetToMeilisearch } from "./syncAssetToMeilisearch";

const CREATED_AT = new Date("2026-09-20T10:00:00.000Z");

const AGENT_UPLOAD = {
  agentConversationAttachment: {
    assistantMessage: null,
    userMessage: {
      conversation: {
        deletedAt: null,
        id: "conversation-1",
        memberId: "member-owner",
        organizationId: "org-1",
        sharedWithCircles: [],
        sharedWithMembers: [],
      },
    },
  },
  bucket: "agent-attachments",
  createdAt: CREATED_AT,
  derivative: {
    caption: "A whiteboard sketch.",
    createdAt: CREATED_AT,
    derivationRevision: 1,
    derivedAt: CREATED_AT,
    embeddingText: "sketch.png. A whiteboard sketch.",
    extractedText: "",
    fileUploadId: "file-1",
    ocrText: "",
    thumbnailKey: "org-1/thumbs/file-1.jpg",
    updatedAt: CREATED_AT,
  },
  fileName: "sketch.png",
  fileSize: 4096,
  id: "file-1",
  locationId: null,
  member: { organizationId: "org-1" },
  memberId: "member-owner",
  mimeType: "image/png",
  objectUrl: "attachments/file-1",
  status: "Uploaded",
  uploadLocation: "Message",
};

const SKETCH_PARTS = [
  { index: 1, kind: "Section", label: "Notes", text: "Second section" },
  { index: 0, kind: "Section", label: "Overview", text: "First section" },
];

const makeDependencies = (upload: unknown, parts: ReadonlyArray<unknown> = []) =>
  Layer.mergeAll(
    AiObservabilityTestLayer,
    Layer.succeed(DocumentSummaryScheduler, { scheduleSummary: () => Effect.void }),
    Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
    Layer.succeed(PrismaService, {
      fileUpload: { findUnique: vi.fn(() => Effect.succeed(upload)) },
      fileUploadDerivative: { upsert: vi.fn() },
      fileUploadPart: { findMany: vi.fn(() => Effect.succeed(parts)) },
      teamMessageBoardPost: { findMany: vi.fn(() => Effect.succeed([])) },
      teamMessageBoardPostComment: { findMany: vi.fn(() => Effect.succeed([])) },
    } as never),
    S3TestLayer,
  );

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

const withThumbnailBase = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["APP_STAGE", "production"],
      ["ASSET_THUMBNAIL_SIGNING_SECRET", "thumbnail-secret"],
    ]),
  ),
);

const withoutThumbnailBase = Effect.withConfigProvider(ConfigProvider.fromMap(new Map()));

describe("syncAssetToMeilisearch", () => {
  it.effect("deletes the document when the upload is no longer live", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAssetToMeilisearch({ fileUploadId: "file-1" });

      const assets = yield* meilisearch.getAssets;
      const parts = yield* meilisearch.getAssetParts;
      expect(assets.deleted).toEqual(["file-1"]);
      expect(assets.added).toEqual([]);
      expect(parts.deletedByFilter).toEqual([{ filter: 'fileUploadId = "file-1"' }]);
      expect(parts.added).toEqual([]);
    }).pipe(
      withoutThumbnailBase,
      Effect.provide(Layer.merge(makeDependencies(null), MeilisearchTestLayer)),
    ),
  );

  it.effect("indexes a live upload from its stored derivative", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAssetToMeilisearch({ fileUploadId: "file-1" });

      const assets = yield* meilisearch.getAssets;
      expect(assets.added).toEqual([
        expect.objectContaining({
          caption: "A whiteboard sketch.",
          conversationId: "conversation-1",
          id: "file-1",
          source: "agent_conversation",
        }),
      ]);
      expect(assets.added[0]).not.toHaveProperty("thumbnailUrl");
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0]);
      expect((yield* meilisearch.getAssetParts).added).toEqual([]);
    }).pipe(
      withoutThumbnailBase,
      Effect.provide(Layer.merge(makeDependencies(AGENT_UPLOAD), MeilisearchTestLayer)),
    ),
  );

  it.effect("replaces the file's parts after upserting its document", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAssetToMeilisearch({ fileUploadId: "file-1" });

      const parts = yield* meilisearch.getAssetParts;
      expect(parts.deletedByFilter).toEqual([{ filter: 'fileUploadId = "file-1"' }]);
      expect(parts.added).toEqual([
        expect.objectContaining({
          conversationId: "conversation-1",
          fileUploadId: "file-1",
          id: "file-1_0",
          kind: "section",
          label: "Overview",
          number: 1,
          ownerMemberId: "member-owner",
          source: "agent_conversation",
        }),
        expect.objectContaining({ id: "file-1_1", label: "Notes", number: 2 }),
      ]);
      expect(yield* meilisearch.getWaitedTaskUids).toEqual([0, 0, 0]);
    }).pipe(
      withoutThumbnailBase,
      Effect.provide(
        Layer.merge(makeDependencies(AGENT_UPLOAD, SKETCH_PARTS), MeilisearchTestLayer),
      ),
    ),
  );

  it.effect("retries without the thumbnail after a vector embedding failure", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      yield* syncAssetToMeilisearch({ fileUploadId: "file-1" });

      const [first, second] = (yield* meilisearch.getAssets).added;
      expect(first?.thumbnailUrl).toContain(`${backendUrl}/asset/thumb/file-1/`);
      expect(second).toMatchObject({ id: "file-1" });
      expect(second).not.toHaveProperty("thumbnailUrl");
    }).pipe(
      withThumbnailBase,
      Effect.provide(Layer.merge(makeDependencies(AGENT_UPLOAD), FirstWaitFailsLayer)),
    ),
  );

  it.effect("fails the sync when a document without a thumbnail cannot be embedded", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(syncAssetToMeilisearch({ fileUploadId: "file-1" }));

      expect(exit).toEqual(Exit.fail(vectorEmbeddingError));
    }).pipe(
      withoutThumbnailBase,
      Effect.provide(Layer.merge(makeDependencies(AGENT_UPLOAD), FirstWaitFailsLayer)),
    ),
  );
});
