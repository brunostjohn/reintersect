import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { ImportedFileTarget } from "#chatImport/discord/files/upload";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";
import { CHAT_IMPORT_FILE_MAX_BYTES } from "#chatImport/constants";
import { DiscordFileUnavailableError } from "#chatImport/discord/files/errors";
import { stageImportedUpload } from "#chatImport/discord/files/upload";
import { openExportPart } from "#chatImport/exportArchive";

export const ARCHIVE_MEDIA_SCHEME = "archive:";

export interface ArchiveMediaRef {
  readonly partId: string;
  readonly entryPath: string;
}

export const archiveMediaRef = ({ partId, entryPath }: ArchiveMediaRef) =>
  `${ARCHIVE_MEDIA_SCHEME}${partId}/${entryPath}`;

export const archiveMediaPartPrefix = (partId: string) => `${ARCHIVE_MEDIA_SCHEME}${partId}/`;

export const parseArchiveMediaRef = (downloadUrl: string | null) =>
  pipe(
    Option.fromNullable(downloadUrl),
    Option.filter((url) => url.startsWith(ARCHIVE_MEDIA_SCHEME)),
    Option.map((url) => url.slice(ARCHIVE_MEDIA_SCHEME.length)),
    Option.flatMap((reference) => {
      const slash = reference.indexOf("/");

      return Option.liftPredicate(
        { partId: reference.slice(0, slash), entryPath: reference.slice(slash + 1) },
        ({ partId, entryPath }) => slash > 0 && partId.length > 0 && entryPath.length > 0,
      );
    }),
  );

export const openArchiveMediaPart = Effect.fn("chatImport.discord.openArchiveMediaPart")(function* (
  partId: string,
) {
  const db = yield* PrismaService;

  const part = Option.filter(
    Option.fromNullable(
      yield* db.chatImportExportPart.findUnique({
        where: { id: partId },
        select: { objectKey: true, objectDeletedAt: true },
      }),
    ),
    ({ objectDeletedAt }) => objectDeletedAt === null,
  );

  if (Option.isNone(part)) return Option.none<ZipArchive>();

  return Option.some(yield* openExportPart(part.value.objectKey));
});

interface UploadArchiveMediaOptions extends ImportedFileTarget {
  readonly archive: Option.Option<ZipArchive>;
  readonly ref: ArchiveMediaRef;
}

export const uploadArchiveMedia = Effect.fn("chatImport.discord.uploadArchiveMedia")(function* ({
  archive,
  ref,
  ...target
}: UploadArchiveMediaOptions) {
  const s3 = yield* S3Service;

  const opened = yield* Option.match(archive, {
    onNone: () =>
      Effect.fail(
        new DiscordFileUnavailableError({
          sourceFileId: target.file.sourceFileId,
          reason: "notFound",
        }),
      ),
    onSome: Effect.succeed,
  });

  return yield* stageImportedUpload({
    ...target,
    upload: (key) =>
      opened.readEntry(ref.entryPath, { maxBytes: CHAT_IMPORT_FILE_MAX_BYTES }).pipe(
        Effect.tap((bytes) =>
          s3.uploadFile({
            bucket: "aphrodite",
            key,
            file: bytes,
            contentLength: bytes.byteLength,
            contentType: target.file.mimetype,
          }),
        ),
        Effect.map((bytes) => bytes.byteLength),
      ),
  });
});
