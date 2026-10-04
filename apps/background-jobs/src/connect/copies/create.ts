import type { FileUploadStatus } from "@reintersect/database/generatedClient";
import type { CreateCopyOptions, OriginVideo, StageCopyOptions } from "#connect/copies/types";
import { PrismaService } from "@reintersect/database";
import { isTransformableFile } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { deterministicConnectId } from "#connect/ids";
import { ConnectApplyRetryableError } from "#connect/types";

const REUSABLE_COPY_STATUSES: ReadonlyArray<FileUploadStatus> = ["Pending", "Uploaded"];

const StoredBucketSchema = Schema.Literal("aphrodite", "apollo");

export interface ConnectCopyIdOptions {
  readonly originFileUploadId: string;
  readonly targetPeerId: string;
}

export const connectCopyId = ({ originFileUploadId, targetPeerId }: ConnectCopyIdOptions) =>
  deterministicConnectId(`connect-copy:${originFileUploadId}:${targetPeerId}`);

const copyRow = ({ origin, copyId, memberId }: CreateCopyOptions) => ({
  id: copyId,
  fileName: origin.fileName,
  mimeType: origin.mimeType,
  fileSize: origin.fileSize,
  memberId,
  width: origin.width,
  height: origin.height,
  blurhash: origin.blurhash,
  pageCount: origin.pageCount,
  imageAnimated: origin.imageAnimated,
  status: "Pending" as const,
});

const createFileCopy = Effect.fn("connect.copies.createFile")(function* (
  options: CreateCopyOptions,
) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  const { origin, copyId, orgId } = options;
  const sourceBucket = Schema.decodeUnknownOption(StoredBucketSchema)(origin.bucket);

  if (Option.isNone(sourceBucket)) {
    yield* Effect.logWarning("Skipping a connect copy from an unsupported bucket", {
      fileUploadId: origin.id,
    });

    return Option.none<string>();
  }

  const key = `${orgId}/files/${copyId}`;
  const copied = yield* s3
    .copyFile({
      sourceBucket: sourceBucket.value,
      sourceKey: origin.objectUrl,
      bucket: "aphrodite",
      key,
    })
    .pipe(
      Effect.as(true),
      Effect.catchTag("S3Error", (error) =>
        Effect.if(error.cause._tag === "MissingObjectCause", {
          onTrue: () => Effect.succeed(false),
          onFalse: () => Effect.fail(new ConnectApplyRetryableError({ code: "file_copy_failed" })),
        }),
      ),
    );

  if (!copied) {
    yield* Effect.logWarning("Skipping a connect copy whose stored object is gone", {
      fileUploadId: origin.id,
    });

    return Option.none<string>();
  }

  yield* db.fileUpload.create({
    data: {
      ...copyRow(options),
      bucket: "aphrodite",
      objectUrl: key,
      transformStatus: isTransformableFile(origin) ? "Pending" : null,
    },
  });

  return Option.some(copyId);
});

const createVideoCopy = Effect.fn("connect.copies.createVideo")(function* (
  options: CreateCopyOptions,
  video: OriginVideo,
) {
  const db = yield* PrismaService;

  const { origin, copyId, orgId } = options;
  const settled =
    video.status === "Errored" ||
    (video.status === "Ready" &&
      video.transcriptStatus !== "Pending" &&
      video.staticRenditionStatus !== "Pending");

  if (!settled) return yield* new ConnectApplyRetryableError({ code: "video_processing" });

  const { cues, ...asset } = video;

  yield* db.$transaction(
    Effect.all([
      db.fileUpload.create({
        data: {
          ...copyRow(options),
          bucket: "mux",
          objectUrl: origin.objectUrl,
          transformStatus: asset.status === "Ready" ? "Pending" : null,
        },
      }),
      db.videoAsset.create({ data: { ...asset, fileUploadId: copyId, orgId } }),
      db.videoAssetTranscriptCue.createMany({
        data: Array.map(cues, (cue) => ({ ...cue, fileUploadId: copyId })),
      }),
    ]),
  );

  return Option.some(copyId);
});

export const stageCopy = Effect.fn("connect.copies.stageCopy")(function* ({
  origin,
  targetPeerId,
  orgId,
  memberId,
}: StageCopyOptions) {
  const db = yield* PrismaService;

  const copyId = connectCopyId({ originFileUploadId: origin.id, targetPeerId });
  const existing = yield* db.fileUpload
    .findUnique({ where: { id: copyId }, select: { status: true } })
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.annotateCurrentSpan({ "connect.copy.reused": Option.isSome(existing) });

  if (Option.isSome(existing)) {
    return Option.liftPredicate(copyId, () =>
      Array.contains(REUSABLE_COPY_STATUSES, existing.value.status),
    );
  }

  const options = { origin, copyId, orgId, memberId };

  return yield* Option.match(Option.fromNullable(origin.videoAsset), {
    onNone: () => createFileCopy(options),
    onSome: (video) => createVideoCopy(options, video),
  });
});
