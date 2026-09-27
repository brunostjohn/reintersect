import { PrismaService } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import { hasAccessToFile } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export interface LoadAccessibleVideoAssetOptions {
  readonly fileUploadId: string;
  readonly memberId: string;
}

export const loadAccessibleVideoAsset = Effect.fn("videos.loadAccessibleVideoAsset")(function* ({
  fileUploadId,
  memberId,
}: LoadAccessibleVideoAssetOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("file_upload.id", fileUploadId);
  yield* hasAccessToFile({ fileId: fileUploadId, memberId });

  return yield* db.videoAsset
    .findUnique({
      where: { fileUploadId },
      include: { fileUpload: { select: { fileName: true } } },
    })
    .pipe(
      Effect.flatMap((asset) =>
        Option.fromNullable(asset).pipe(
          Effect.orElseFail(() => new NotFoundError({ message: "Video not found" })),
        ),
      ),
    );
});
