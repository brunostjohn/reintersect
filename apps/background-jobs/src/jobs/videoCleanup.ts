import type { VideoCleanupTarget } from "./types";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { Mux } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";

export const videoCleanupDeleters = Effect.gen(function* () {
  const db = yield* PrismaService;
  const { cancelDirectUpload, deleteAsset } = yield* Mux;

  const handOverAsset = Effect.fn("VideoCleanup.handOverAsset")(
    function* (muxAssetId: string) {
      const owner = yield* db.videoAsset.findUnique({
        where: { muxAssetId },
        select: { fileUploadId: true, playbackId: true },
      });
      const heir = yield* Effect.transposeMapOption(
        Option.flatMap(Option.fromNullable(owner), ({ fileUploadId, playbackId }) =>
          Option.map(Option.fromNullable(playbackId), (shared) => ({ fileUploadId, shared })),
        ),
        ({ fileUploadId, shared }) =>
          db.videoAsset.findFirst({
            where: {
              playbackId: shared,
              muxAssetId: null,
              fileUploadId: { not: fileUploadId },
              fileUpload: { status: "Uploaded" },
            },
            orderBy: { createdAt: "asc" },
            select: { fileUploadId: true },
          }),
      ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));

      yield* Effect.annotateCurrentSpan({ "video.asset_shared": Option.isSome(heir) });
      yield* Effect.transposeMapOption(heir, ({ fileUploadId }) =>
        db.$transaction(
          Effect.all([
            db.videoAsset.updateMany({
              where: { muxAssetId },
              data: { muxAssetId: null, muxUploadId: null },
            }),
            db.videoAsset.updateMany({
              where: { fileUploadId, muxAssetId: null },
              data: { muxAssetId },
            }),
          ]),
        ),
      );

      return Option.isSome(heir);
    },
    Effect.mapError(
      () => new GenericError({ message: "Failed to check the video's other references." }),
    ),
  );

  const deleteOwnedAsset = Effect.fn("VideoCleanup.deleteOwnedAsset")(function* (
    muxAssetId: string,
  ) {
    const handedOver = yield* handOverAsset(muxAssetId);

    yield* deleteAsset(muxAssetId).pipe(Effect.unless(() => handedOver));
  });

  const deleteVideoResources = Effect.fn("VideoCleanup.deleteVideoResources")(
    function* ({ videoAsset }: VideoCleanupTarget) {
      const resources = Option.fromNullable(videoAsset);

      yield* pipe(
        resources,
        Option.flatMapNullable(({ muxAssetId }) => muxAssetId),
        Option.map(deleteOwnedAsset),
        Option.orElse(() =>
          pipe(
            resources,
            Option.flatMapNullable(({ muxUploadId }) => muxUploadId),
            Option.map(cancelDirectUpload),
          ),
        ),
        Option.getOrElse(() => Effect.void),
      );
    },
    Effect.catchIf(
      (error) => error._tag === "MuxError" && error.reason === "NotFound",
      () => Effect.void,
    ),
  );

  return { deleteVideoResources };
});
