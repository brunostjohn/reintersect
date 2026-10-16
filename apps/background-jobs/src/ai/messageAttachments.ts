import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { filePreviewKind } from "@reintersect/effect/types";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic";
import { Array, Match, String } from "effect";

export const MESSAGE_ATTACHMENTS_SELECT = {
  where: { status: "Uploaded" },
  select: { id: true, fileName: true, mimeType: true },
} satisfies Prisma.FileUploadFindManyArgs;

interface MessageAttachment {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
}

interface WithMessageAttachmentsOptions {
  readonly content: JSONContent;
  readonly attachments?: ReadonlyArray<MessageAttachment>;
}

export const withMessageAttachments = ({
  content,
  attachments = [],
}: WithMessageAttachmentsOptions): JSONContent => {
  const embedded = getUploadAssetIds(content);
  const files = Array.filter(
    Array.dedupeWith(attachments, (first, second) => first.id === second.id),
    ({ id }) => !Array.contains(embedded, id),
  );

  return {
    ...content,
    content: [
      ...(content.content ?? []),
      ...Array.map(files, (file) => ({
        type: Match.value(filePreviewKind(file)).pipe(
          Match.when("image", () => "image"),
          Match.when("text", () => "file"),
          Match.orElse(() => (String.startsWith("video/")(file.mimeType) ? "video" : "file")),
        ),
        attrs: { id: file.id, title: file.fileName },
      })),
    ],
  };
};
