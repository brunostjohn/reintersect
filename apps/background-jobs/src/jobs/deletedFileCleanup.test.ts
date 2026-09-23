import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Test, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { DeletedFileCleanup } from "./deletedFileCleanup";

const MARKED_FILE = {
  bucket: "aphrodite",
  id: "file-1",
  objectUrl: "org-1/chart.png",
  status: "MarkedForDeletion",
};

describe("DeletedFileCleanup", () => {
  it.effect("removes the object, its thumbnail and its derivative row", () => {
    const deleteDerivatives = vi.fn(() => Effect.succeed({ count: 1 }));
    const markDeleted = vi.fn(() => Effect.succeed({ count: 1 }));
    const prisma = Layer.succeed(PrismaService, {
      fileUpload: {
        findMany: vi.fn(() => Effect.succeed([MARKED_FILE])),
        updateMany: markDeleted,
      },
      fileUploadDerivative: {
        deleteMany: deleteDerivatives,
        findUnique: vi.fn(() => Effect.succeed({ thumbnailKey: "org-1/thumbs/file-1.jpg" })),
      },
    } as never);

    return Effect.gen(function* () {
      const s3 = yield* S3Test;

      yield* DeletedFileCleanup.run({}, Option.none());

      expect(yield* s3.getDeletedFiles).toEqual([
        { bucket: "aphrodite", key: "org-1/thumbs/file-1.jpg" },
        { bucket: "aphrodite", key: "org-1/chart.png" },
      ]);
      expect(deleteDerivatives).toHaveBeenCalledWith({ where: { fileUploadId: "file-1" } });
      expect(markDeleted).toHaveBeenCalledWith({
        where: { id: "file-1", status: "MarkedForDeletion" },
        data: { status: "Deleted" },
      });
    }).pipe(Effect.provide(Layer.merge(prisma, S3TestLayer)));
  });
});
