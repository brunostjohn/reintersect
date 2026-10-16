import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { FilePreviewKind, filePreviewKind } from "@reintersect/effect/types";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { attachmentRefs } from "#assets/attachmentRefs";

export const AttachmentSummary = Schema.Struct({
  assetId: Schema.String,
  fileName: Schema.String,
  mediaCategory: FilePreviewKind,
  fileSize: Schema.Number,
});

export type AttachmentSummary = typeof AttachmentSummary.Type;

export interface AttachmentContent {
  readonly content: JSONContent;
  readonly key: string;
  readonly location: "Comment" | "Post";
}

export const attachmentSummaries = Effect.fn("ai.attachmentSummaries")(function* (
  contents: ReadonlyArray<AttachmentContent>,
) {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;

  const refsByContent = Array.map(
    contents,
    (content) => [content, attachmentRefs(content.content)] as const,
  );
  const assetIds = pipe(
    refsByContent,
    Array.flatMap(([, refs]) => Array.map(refs, ({ id }) => id)),
    Array.dedupe,
  );
  const commentIds = pipe(
    contents,
    Array.filter(({ location }) => location === "Comment"),
    Array.map(({ key }) => key),
    Array.dedupe,
  );
  const uploads = yield* Effect.if(assetIds.length > 0 || commentIds.length > 0, {
    onTrue: () =>
      db.fileUpload.findMany({
        where: {
          status: "Uploaded",
          member: { organizationId: currentUser.orgId },
          OR: [
            {
              id: { in: assetIds },
              OR: Array.map(contents, ({ key, location }) => ({
                uploadLocation: location,
                locationId: key,
              })),
            },
            ...Array.map(commentIds, (commentId) => ({
              commentId,
              uploadLocation: "Comment" as const,
              locationId: commentId,
            })),
          ],
        },
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          fileSize: true,
          uploadLocation: true,
          locationId: true,
          commentId: true,
        },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const uploadsById = HashMap.fromIterable(
    Array.map(uploads, (upload) => [upload.id, upload] as const),
  );

  return Array.map(refsByContent, ([{ key, location }, refs]) => {
    const ids = pipe(
      Array.map(refs, ({ id }) => id),
      Array.appendAll(
        Array.flatMap(uploads, ({ id, commentId }) =>
          location === "Comment" && commentId === key ? [id] : [],
        ),
      ),
      Array.dedupe,
    );

    return Array.filterMap(ids, (id) =>
      pipe(
        HashMap.get(uploadsById, id),
        Option.filter((upload) => upload.uploadLocation === location && upload.locationId === key),
        Option.map((upload) => ({
          assetId: upload.id,
          fileName: upload.fileName,
          mediaCategory: filePreviewKind(upload),
          fileSize: upload.fileSize,
        })),
      ),
    );
  });
});
