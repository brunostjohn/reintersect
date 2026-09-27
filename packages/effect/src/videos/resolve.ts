import type { Prisma } from "@reintersect/database/generatedClient";
import type { VideoCorrelationKeys } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { isRetryableMuxError, MUX_READ_RETRY, Mux, type MuxAsset } from "#services/mux/index";

const findByUniqueKey = Effect.fn("videos.findByUniqueKey")(function* (
  where: Prisma.VideoAssetWhereUniqueInput,
) {
  const db = yield* PrismaService;

  const row = yield* db.videoAsset.findUnique({ where, select: { fileUploadId: true } });

  return Option.map(Option.fromNullable(row), ({ fileUploadId }) => fileUploadId);
});

export const findVideoFileUploadId = Effect.fn("videos.findFileUploadId")(function* ({
  passthrough,
  muxAssetId,
  muxUploadId,
}: VideoCorrelationKeys) {
  const lookups: ReadonlyArray<Option.Option<Prisma.VideoAssetWhereUniqueInput>> = [
    Option.map(Option.fromNullable(passthrough), (fileUploadId) => ({ fileUploadId })),
    Option.map(Option.fromNullable(muxAssetId), (assetId) => ({ muxAssetId: assetId })),
    Option.map(Option.fromNullable(muxUploadId), (uploadId) => ({ muxUploadId: uploadId })),
  ];

  return yield* Effect.reduce(Array.getSomes(lookups), Option.none<string>(), (found, where) =>
    Option.match(found, {
      onNone: () => findByUniqueKey(where),
      onSome: () => Effect.succeed(found),
    }),
  );
});

const passthroughFromMux = Effect.fn("videos.passthroughFromMux")(function* (muxAssetId: string) {
  const mux = yield* Mux;

  const asset = yield* mux.retrieveAsset(muxAssetId).pipe(
    Effect.retry({ schedule: MUX_READ_RETRY, while: isRetryableMuxError }),
    Effect.asSome,
    Effect.catchTag("MuxError", (error) =>
      error.reason === "NotFound" ? Effect.succeed(Option.none<MuxAsset>()) : Effect.fail(error),
    ),
  );

  return pipe(
    asset,
    Option.flatMap(({ passthrough }) => Option.fromNullable(passthrough)),
  );
});

export const resolveVideoFileUploadId = Effect.fn("videos.resolveFileUploadId")(function* (
  keys: VideoCorrelationKeys,
) {
  const stored = yield* findVideoFileUploadId(keys);

  if (Option.isSome(stored) || keys.muxAssetId === null) return stored;

  const passthrough = yield* passthroughFromMux(keys.muxAssetId);

  return yield* Option.match(passthrough, {
    onNone: () => Effect.succeed(Option.none<string>()),
    onSome: (fileUploadId) => findByUniqueKey({ fileUploadId }),
  });
});
