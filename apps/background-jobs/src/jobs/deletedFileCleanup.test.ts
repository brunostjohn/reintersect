import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { S3Test, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { DeletedFileCleanup } from "./deletedFileCleanup";

const RASTER_VARIANT_KEYS = ["org-1/variants/file-1/w320.webp", "org-1/variants/file-1/w768.avif"];
const DOCUMENT_VARIANT_KEY = "org-1/variants/file-2/w320.webp";

const markedFile = (id: string, mimeType: string, objectUrl: string) => ({
  bucket: "aphrodite",
  id,
  member: { organizationId: "org-1" },
  mimeType,
  objectUrl,
});

const makePrisma = (files: ReadonlyArray<ReturnType<typeof markedFile>>) => {
  const deleteDerivatives = vi.fn(() => Effect.succeed({ count: 1 }));
  const findMany = vi.fn(() => Effect.succeed(files));
  const markDeleted = vi.fn(() => Effect.succeed({ count: 1 }));
  const layer = Layer.succeed(PrismaService, {
    fileUpload: { findMany, updateMany: markDeleted },
    fileUploadDerivative: {
      deleteMany: deleteDerivatives,
      findUnique: vi.fn(() => Effect.succeed({ thumbnailKey: "org-1/thumbs/file-1.jpg" })),
    },
  } as never);

  return { deleteDerivatives, findMany, layer, markDeleted };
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
  it.effect("removes the object, its thumbnail, its derivative row and its variant ladder", () => {
    const prisma = makePrisma([markedFile("file-1", "image/png", "org-1/chart.png")]);

    return Effect.gen(function* () {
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
      expect(prisma.markDeleted).toHaveBeenCalledWith({
        where: { id: "file-1", status: "MarkedForDeletion" },
        data: { status: "Deleted" },
      });
    }).pipe(Effect.provide(Layer.merge(prisma.layer, S3TestLayer)));
  });

  it.effect("never touches the variant prefix of a non-raster file", () => {
    const prisma = makePrisma([markedFile("file-2", "application/pdf", "org-1/report.pdf")]);

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* seedVariants([DOCUMENT_VARIANT_KEY]);
      yield* DeletedFileCleanup.run({}, Option.none());

      const deleted = yield* s3.getDeletedFiles;

      expect(deleted).toContainEqual({ bucket: "aphrodite", key: "org-1/report.pdf" });
      expect(deleted).not.toContainEqual({ bucket: "aphrodite", key: DOCUMENT_VARIANT_KEY });
    }).pipe(Effect.provide(Layer.merge(prisma.layer, S3TestLayer)));
  });
});
