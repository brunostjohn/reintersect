import { PrismaService } from "@reintersect/database";
import { Mux, type MuxAsset, S3Service } from "@reintersect/effect/services";
import {
  applyAssetSnapshot,
  captureVideoOutcome,
  erroredOutcome,
  errorMessageFor,
  MUX_BUCKET,
} from "@reintersect/effect/videos";
import { Effect, Match, Option } from "effect";

const SOURCE_URL_TTL_SECONDS = 21_600;

interface IngestSource {
  readonly bucket: string;
  readonly objectUrl: string;
}

const presignSource = Effect.fn("videos.ingest.presignSource")(function* ({
  bucket,
  objectUrl,
}: IngestSource) {
  const s3 = yield* S3Service;

  return yield* Match.value(bucket).pipe(
    Match.when(s3.agentAttachmentsBucket, () =>
      s3.getAgentAttachment(objectUrl, { expiresIn: SOURCE_URL_TTL_SECONDS }).pipe(Effect.asSome),
    ),
    Match.when(Match.is("aphrodite", "apollo"), (cdn) =>
      s3.getFile({ key: objectUrl, cdn, expireIn: SOURCE_URL_TTL_SECONDS }).pipe(Effect.asSome),
    ),
    Match.orElse(() => Effect.succeed(Option.none<string>())),
  );
});

export const markIngestErrored = Effect.fn("videos.ingest.markErrored")(function* (
  fileUploadId: string,
) {
  const db = yield* PrismaService;

  const { count } = yield* db.videoAsset.updateMany({
    where: { fileUploadId, status: { in: ["Uploading", "Preparing"] } },
    data: { status: "Errored", errorMessage: errorMessageFor(null) },
  });

  return erroredOutcome({ fileUploadId, count, reason: "provider" });
});

export const ingestAgentVideo = Effect.fn("videos.ingestAgentVideo")(function* (
  fileUploadId: string,
) {
  const db = yield* PrismaService;
  const mux = yield* Mux;

  const loaded = yield* db.fileUpload
    .findUnique({
      where: { id: fileUploadId },
      select: {
        status: true,
        mimeType: true,
        bucket: true,
        objectUrl: true,
        fileName: true,
        member: { select: { organizationId: true } },
        videoAsset: { select: { muxAssetId: true, status: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));
  const eligible = Option.filter(
    loaded,
    (upload) =>
      upload.status === "Uploaded" &&
      upload.mimeType.startsWith("video/") &&
      upload.bucket !== MUX_BUCKET,
  );

  if (Option.isNone(eligible)) {
    return yield* Effect.logInfo("Skipped video ingest", { fileUploadId, reason: "ineligible" });
  }

  const file = eligible.value;

  if (file.videoAsset?.muxAssetId != null || file.videoAsset?.status === "Errored") {
    return yield* Effect.logInfo("Skipped video ingest", { fileUploadId, reason: "ingested" });
  }

  const url = yield* presignSource(file);

  if (Option.isNone(url)) {
    return yield* Effect.logInfo("Skipped video ingest", { fileUploadId, reason: "bucket" });
  }

  yield* db.videoAsset.upsert({
    where: { fileUploadId },
    create: { fileUploadId, orgId: file.member.organizationId, status: "Preparing" },
    update: { status: "Preparing" },
  });

  const created = yield* mux
    .createAssetFromUrl({ url: url.value, passthrough: fileUploadId, title: file.fileName })
    .pipe(
      Effect.asSome,
      Effect.catchTag("MuxError", (error) =>
        Effect.if(error.retryable, {
          onTrue: () => Effect.fail(error),
          onFalse: () =>
            markIngestErrored(fileUploadId).pipe(
              Effect.flatMap((errored) => captureVideoOutcome(errored, { stage: "ingest" })),
              Effect.as(Option.none<MuxAsset>()),
            ),
        }),
      ),
    );

  if (Option.isNone(created)) return;

  const asset = created.value;

  yield* Effect.annotateCurrentSpan({
    "file_upload.id": fileUploadId,
    "video.asset_status": asset.status,
  });
  yield* db.videoAsset.update({ where: { fileUploadId }, data: { muxAssetId: asset.id } });

  const snapshot = yield* applyAssetSnapshot(asset);

  yield* Option.match(snapshot, {
    onNone: () => Effect.void,
    onSome: (settled) => captureVideoOutcome(settled, { stage: "processing" }),
  });
});
