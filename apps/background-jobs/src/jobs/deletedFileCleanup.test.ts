import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MuxError, S3Service } from "@reintersect/effect/services";
import {
  MeilisearchTest,
  MeilisearchTestLayer,
  MuxTest,
  MuxTestLayer,
  S3Test,
  S3TestLayer,
} from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { DeletedFileCleanup } from "./deletedFileCleanup";

const RASTER_VARIANT_KEYS = ["org-1/variants/file-1/w320.webp", "org-1/variants/file-1/w768.avif"];
const PDF_VARIANT_KEY = "org-1/variants/file-3/w320.webp";
const IWORK_PAGE_VARIANT_KEY = "org-1/variants/file-4/p2/w1536.jpeg";
const DOCUMENT_VARIANT_KEY = "org-1/variants/file-2/w320.webp";
const POSTER_VARIANT_KEYS = [
  "org-1/variants/video-1/w320.webp",
  "org-1/variants/video-1/w1920.jpeg",
];

interface VideoResources {
  readonly muxAssetId: string | null;
  readonly muxUploadId: string | null;
}

interface MarkedFileOptions {
  readonly bucket?: string;
  readonly videoAsset?: VideoResources | null;
}

const markedFile = (
  id: string,
  mimeType: string,
  objectUrl: string,
  { bucket = "aphrodite", videoAsset = null }: MarkedFileOptions = {},
) => ({
  bucket,
  fileName: objectUrl.slice(objectUrl.lastIndexOf("/") + 1),
  id,
  member: { organizationId: "org-1" },
  mimeType,
  objectUrl,
  videoAsset,
});

const muxVideo = (muxAssetId: string) =>
  markedFile("video-1", "video/mp4", "upload-1", {
    bucket: "mux",
    videoAsset: { muxAssetId, muxUploadId: "upload-1" },
  });

const muxFailure = (reason: MuxError["reason"]) =>
  new MuxError({ operation: "deleteAsset", reason, retryable: false, message: "Mux failed" });

const TestLayer = Layer.mergeAll(S3TestLayer, MuxTestLayer, MeilisearchTestLayer);

const makePrisma = (files: ReadonlyArray<ReturnType<typeof markedFile>>) => {
  const deleteDerivatives = vi.fn(() => Effect.succeed({ count: 1 }));
  const deleteParts = vi.fn(() => Effect.succeed({ count: 3 }));
  const findMany = vi.fn(() => Effect.succeed(files));
  const markDeleted = vi.fn(() => Effect.succeed({ count: 1 }));
  const deleteVideoAssets = vi.fn(() => Effect.succeed({ count: 1 }));
  const layer = Layer.succeed(PrismaService, {
    fileUpload: { findMany, updateMany: markDeleted },
    videoAsset: { deleteMany: deleteVideoAssets, findUnique: () => Effect.succeed(null) },
    fileUploadDerivative: {
      deleteMany: deleteDerivatives,
      findUnique: vi.fn(() => Effect.succeed({ thumbnailKey: "org-1/thumbs/file-1.jpg" })),
    },
    fileUploadPart: { deleteMany: deleteParts },
  } as never);

  return { deleteDerivatives, deleteParts, deleteVideoAssets, findMany, layer, markDeleted };
};

const seedVariants = Effect.fn("DeletedFileCleanupJob.test.seedVariants")(function* (
  keys: ReadonlyArray<string>,
) {
  const s3 = yield* S3Service;

  yield* Effect.forEach(keys, (key) => s3.uploadFile({ bucket: "aphrodite", file: "", key }), {
    discard: true,
  });
});

describe("DeletedFileCleanup", () => {
  it.effect("removes the object, its thumbnail, its derivative, its parts and its variants", () => {
    const prisma = makePrisma([markedFile("file-1", "image/png", "org-1/chart.png")]);

    return Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;
      const s3 = yield* S3Test;

      yield* seedVariants(RASTER_VARIANT_KEYS);
      yield* DeletedFileCleanup.run({}, Option.none());

      expect(yield* s3.getDeletedFiles).toEqual([
        { bucket: "aphrodite", key: "org-1/thumbs/file-1.jpg" },
        { bucket: "aphrodite", key: RASTER_VARIANT_KEYS[0] },
        { bucket: "aphrodite", key: RASTER_VARIANT_KEYS[1] },
        { bucket: "aphrodite", key: "org-1/chart.png" },
      ]);
      expect(prisma.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({ member: { select: { organizationId: true } } }),
        }),
      );
      expect(prisma.deleteDerivatives).toHaveBeenCalledWith({ where: { fileUploadId: "file-1" } });
      expect(prisma.deleteParts).toHaveBeenCalledWith({ where: { fileUploadId: "file-1" } });
      expect((yield* meilisearch.getAssetParts).deletedByFilter).toEqual([
        { filter: 'fileUploadId = "file-1"' },
      ]);
      expect(prisma.markDeleted).toHaveBeenCalledWith({
        where: { id: "file-1", status: "MarkedForDeletion" },
        data: { status: "Deleted" },
      });
    }).pipe(Effect.provide(Layer.merge(prisma.layer, TestLayer)));
  });

  it.effect("removes the variant ladder rendered from a PDF", () => {
    const prisma = makePrisma([markedFile("file-3", "application/pdf", "org-1/report.pdf")]);

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* seedVariants([PDF_VARIANT_KEY]);
      yield* DeletedFileCleanup.run({}, Option.none());

      const deleted = yield* s3.getDeletedFiles;

      expect(deleted).toContainEqual({ bucket: "aphrodite", key: "org-1/report.pdf" });
      expect(deleted).toContainEqual({ bucket: "aphrodite", key: PDF_VARIANT_KEY });
    }).pipe(Effect.provide(Layer.merge(prisma.layer, TestLayer)));
  });

  it.effect("removes the page variants rendered from an iWork file", () => {
    const prisma = makePrisma([markedFile("file-4", "", "org-1/Plan.pages")]);

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* seedVariants([IWORK_PAGE_VARIANT_KEY]);
      yield* DeletedFileCleanup.run({}, Option.none());

      const deleted = yield* s3.getDeletedFiles;

      expect(deleted).toContainEqual({ bucket: "aphrodite", key: IWORK_PAGE_VARIANT_KEY });
    }).pipe(Effect.provide(Layer.merge(prisma.layer, TestLayer)));
  });

  it.effect("never touches the variant prefix of a non-transformable file", () => {
    const prisma = makePrisma([
      markedFile(
        "file-2",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "org-1/report.docx",
      ),
    ]);

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* seedVariants([DOCUMENT_VARIANT_KEY]);
      yield* DeletedFileCleanup.run({}, Option.none());

      const deleted = yield* s3.getDeletedFiles;

      expect(deleted).toContainEqual({ bucket: "aphrodite", key: "org-1/report.docx" });
      expect(deleted).not.toContainEqual({ bucket: "aphrodite", key: DOCUMENT_VARIANT_KEY });
    }).pipe(Effect.provide(Layer.merge(prisma.layer, TestLayer)));
  });

  it.effect("deletes a Mux video's asset, poster ladder and video row without an object", () => {
    const prisma = makePrisma([muxVideo("asset-1")]);

    return Effect.gen(function* () {
      const mux = yield* MuxTest;
      const s3 = yield* S3Test;

      yield* seedVariants(POSTER_VARIANT_KEYS);
      yield* DeletedFileCleanup.run({}, Option.none());

      expect(yield* mux.calls).toEqual([
        { operation: "deleteAsset", args: { assetId: "asset-1" } },
      ]);
      expect(yield* s3.getDeletedFiles).toEqual([
        { bucket: "aphrodite", key: "org-1/thumbs/file-1.jpg" },
        { bucket: "aphrodite", key: POSTER_VARIANT_KEYS[0] },
        { bucket: "aphrodite", key: POSTER_VARIANT_KEYS[1] },
      ]);
      expect(prisma.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            videoAsset: { select: { muxAssetId: true, muxUploadId: true } },
          }),
        }),
      );
      expect(prisma.deleteVideoAssets).toHaveBeenCalledWith({
        where: { fileUploadId: "video-1" },
      });
      expect(prisma.markDeleted).toHaveBeenCalledWith({
        where: { id: "video-1", status: "MarkedForDeletion" },
        data: { status: "Deleted" },
      });
    }).pipe(Effect.provide(Layer.merge(prisma.layer, TestLayer)));
  });

  it.effect("completes the deletion when Mux no longer has the asset", () => {
    const prisma = makePrisma([muxVideo("asset-gone")]);

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* mux.failNext("deleteAsset", muxFailure("NotFound"));
      yield* DeletedFileCleanup.run({}, Option.none());

      expect(prisma.deleteVideoAssets).toHaveBeenCalledWith({
        where: { fileUploadId: "video-1" },
      });
      expect(prisma.markDeleted).toHaveBeenCalled();
    }).pipe(Effect.provide(Layer.merge(prisma.layer, TestLayer)));
  });

  it.effect("keeps the file marked when Mux fails to delete the asset", () => {
    const prisma = makePrisma([muxVideo("asset-1")]);

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* mux.failNext("deleteAsset", muxFailure("Upstream"));
      yield* DeletedFileCleanup.run({}, Option.none());

      expect(prisma.deleteVideoAssets).not.toHaveBeenCalled();
      expect(prisma.markDeleted).not.toHaveBeenCalled();
    }).pipe(Effect.provide(Layer.merge(prisma.layer, TestLayer)));
  });

  it.effect("deletes both the stored object and the Mux asset of an R2 video", () => {
    const prisma = makePrisma([
      markedFile("video-2", "video/mp4", "org-1/clip.mp4", {
        videoAsset: { muxAssetId: "asset-2", muxUploadId: null },
      }),
    ]);

    return Effect.gen(function* () {
      const mux = yield* MuxTest;
      const s3 = yield* S3Test;

      yield* DeletedFileCleanup.run({}, Option.none());

      expect(yield* mux.calls).toEqual([
        { operation: "deleteAsset", args: { assetId: "asset-2" } },
      ]);
      expect(yield* s3.getDeletedFiles).toContainEqual({
        bucket: "aphrodite",
        key: "org-1/clip.mp4",
      });
      expect(prisma.deleteVideoAssets).toHaveBeenCalledWith({
        where: { fileUploadId: "video-2" },
      });
    }).pipe(Effect.provide(Layer.merge(prisma.layer, TestLayer)));
  });
});
