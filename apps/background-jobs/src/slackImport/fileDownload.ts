import type { Prisma } from "@reintersect/database";
import type { SlackToken } from "@reintersect/effect/services";
import { Readable } from "node:stream";
import { FileSystem } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { S3Service, Slack } from "@reintersect/effect/services";
import { Effect, Exit, Match, Schema, Stream } from "effect";
import {
  SLACK_FILE_DOWNLOAD_TIMEOUT,
  SLACK_FILE_MAX_BYTES,
  SLACK_FILE_RETRY_SCHEDULE,
} from "#slackImport/constants";

export class SlackFileDownloadTimeoutError extends Schema.TaggedError<SlackFileDownloadTimeoutError>()(
  "SlackFileDownloadTimeoutError",
  { slackFileId: Schema.String },
) {}

export type ClaimedSlackFile = Pick<
  Prisma.SlackImportFileModel,
  "id" | "importId" | "slackFileId" | "name" | "mimetype" | "sizeBytes" | "firstMessageId"
> & { readonly urlPrivateDownload: string; readonly permalink: string | null };

interface DownloadSlackFileOptions {
  readonly file: ClaimedSlackFile;
  readonly token: SlackToken;
  readonly organizationId: string;
  readonly memberId: string;
}

export const downloadSlackFile = Effect.fn("slackImport.downloadSlackFile")(function* ({
  file,
  token,
  organizationId,
  memberId,
}: DownloadSlackFileOptions) {
  const db = yield* PrismaService;
  const fs = yield* FileSystem.FileSystem;
  const s3 = yield* S3Service;
  const slack = yield* Slack;

  const fileUploadId = createId();
  const objectUrl = `${organizationId}/files/${fileUploadId}`;
  const maxBytes =
    file.sizeBytes > 0 ? Math.min(file.sizeBytes, SLACK_FILE_MAX_BYTES) : SLACK_FILE_MAX_BYTES;
  const transfer = Effect.scoped(
    Effect.gen(function* () {
      const download = yield* slack.downloadPrivateFile({
        token,
        url: file.urlPrivateDownload,
        maxBytes,
      });
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "slack-file-" });
      const path = `${directory}/file`;

      yield* download.body.pipe(Stream.run(fs.sink(path)));

      const { size } = yield* fs.stat(path);
      const sizeBytes = Number(size);

      yield* s3.uploadFile({
        bucket: "aphrodite",
        key: objectUrl,
        file: Readable.from(Stream.toAsyncIterable(fs.stream(path))),
        contentLength: sizeBytes,
        contentType: file.mimetype,
      });

      return sizeBytes;
    }),
  ).pipe(
    Effect.timeoutFail({
      duration: SLACK_FILE_DOWNLOAD_TIMEOUT,
      onTimeout: () => new SlackFileDownloadTimeoutError({ slackFileId: file.slackFileId }),
    }),
    Effect.retry({
      schedule: SLACK_FILE_RETRY_SCHEDULE,
      while: (error) =>
        Match.value(error).pipe(
          Match.tag("SlackApiError", ({ cause }) => cause._tag !== "SlackPlatformCause"),
          Match.tag("S3Error", "SlackFileDownloadTimeoutError", () => true),
          Match.orElse(() => false),
        ),
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.file.id": file.id,
    "slack_import.file.size_bytes": file.sizeBytes,
  });

  return yield* Effect.acquireUseRelease(
    db.fileUpload.create({
      data: {
        id: fileUploadId,
        fileName: file.name,
        mimeType: file.mimetype,
        fileSize: Math.round(file.sizeBytes),
        memberId,
        uploadLocation: "SlackArchive",
        locationId: file.firstMessageId,
        bucket: "aphrodite",
        objectUrl,
        status: "Pending",
      },
      select: { id: true },
    }),
    () => transfer.pipe(Effect.map((sizeBytes) => ({ fileUploadId, sizeBytes }))),
    (_, exit) =>
      Exit.isFailure(exit)
        ? db.fileUpload
            .updateMany({
              where: { id: fileUploadId, status: "Pending" },
              data: { status: "Failed" },
            })
            .pipe(Effect.ignore)
        : Effect.void,
  );
});
