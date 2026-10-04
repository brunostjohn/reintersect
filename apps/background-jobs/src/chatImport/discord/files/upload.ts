import type { ClaimedImportFile } from "#chatImport/fileQueue";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit } from "effect";

export interface ImportedFileTarget {
  readonly file: ClaimedImportFile;
  readonly organizationId: string;
  readonly memberId: string;
}

interface StageImportedUploadOptions<E, R> extends ImportedFileTarget {
  readonly upload: (objectKey: string) => Effect.Effect<number, E, R>;
}

export const stageImportedUpload = Effect.fn("chatImport.discord.stageImportedUpload")(function* <
  E,
  R,
>({ file, organizationId, memberId, upload }: StageImportedUploadOptions<E, R>) {
  const db = yield* PrismaService;

  const fileUploadId = createId();
  const objectUrl = `${organizationId}/files/${fileUploadId}`;

  yield* Effect.annotateCurrentSpan({
    "chat_import.file.id": file.id,
    "chat_import.file.size_bytes": file.sizeBytes,
  });

  return yield* Effect.acquireUseRelease(
    db.fileUpload.create({
      data: {
        id: fileUploadId,
        fileName: file.name,
        mimeType: file.mimetype,
        fileSize: Math.round(file.sizeBytes),
        memberId,
        uploadLocation: "ChatArchive",
        locationId: file.firstMessageId,
        bucket: "aphrodite",
        objectUrl,
        status: "Pending",
      },
      select: { id: true },
    }),
    () => upload(objectUrl).pipe(Effect.map((sizeBytes) => ({ fileUploadId, sizeBytes }))),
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
