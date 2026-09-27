import type { VideoCleanupTarget } from "./types";
import { Mux } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";

export const videoCleanupDeleters = Effect.gen(function* () {
  const { cancelDirectUpload, deleteAsset } = yield* Mux;

  const deleteVideoResources = Effect.fn("VideoCleanup.deleteVideoResources")(
    function* ({ videoAsset }: VideoCleanupTarget) {
      const resources = Option.fromNullable(videoAsset);

      yield* pipe(
        resources,
        Option.flatMapNullable(({ muxAssetId }) => muxAssetId),
        Option.map(deleteAsset),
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
      (error) => error.reason === "NotFound",
      () => Effect.void,
    ),
  );

  return { deleteVideoResources };
});
