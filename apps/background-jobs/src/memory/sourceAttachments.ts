import type { FileUploadStatus, Prisma, UploadLocation } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { assetMarker } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, Order, pipe, Struct } from "effect";
import { assetKind } from "#assets/assetDocument";
import { attachmentRefs } from "#assets/attachmentRefs";

export const MEMORY_ATTACHMENT_CAPTION_MAX_CHARS = 400;
export const MEMORY_ATTACHMENT_OCR_MAX_CHARS = 1024;
export const MEMORY_ATTACHMENT_TEXT_MAX_CHARS = 2560;
export const MEMORY_MESSAGE_ATTACHMENTS_MAX = 6;
export const MEMORY_MESSAGE_ATTACHMENTS_MAX_CHARS = 8000;

export const MEMORY_ATTACHMENT_BLOCK_HEADER = "[attachments shared with this message]";

const TRUNCATION_MARKER = " [truncated]";
const LINE_SEPARATOR = "\n";
const BLOCK_SEPARATOR = "\n\n";
const PENDING_DERIVATION_REVISION = 0;

export interface MemoryAttachmentDerivative {
  readonly caption: string;
  readonly derivationRevision: number;
  readonly extractedText: string;
  readonly ocrText: string;
}

export interface MemoryAttachment {
  readonly derivative: MemoryAttachmentDerivative | null;
  readonly fileName: string;
  readonly fileSize: number;
  readonly id: string;
  readonly mimeType: string;
}

export interface MemoryConversationAttachment {
  readonly position: number;
  readonly fileUpload: {
    readonly derivative: MemoryAttachmentDerivative | null;
    readonly fileName: string;
    readonly fileSize: number;
    readonly id: string;
    readonly mimeType: string;
    readonly objectUrl: string;
    readonly status: FileUploadStatus;
  };
}

export const MEMORY_ATTACHMENT_DERIVATIVE_SELECT = {
  caption: true,
  derivationRevision: true,
  extractedText: true,
  ocrText: true,
} satisfies Prisma.FileUploadDerivativeSelect;

const MEMORY_ATTACHMENT_UPLOAD_SELECT = {
  id: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  uploadLocation: true,
  locationId: true,
  derivative: { select: MEMORY_ATTACHMENT_DERIVATIVE_SELECT },
} satisfies Prisma.FileUploadSelect;

type MemoryAttachmentUpload = Prisma.FileUploadGetPayload<{
  select: typeof MEMORY_ATTACHMENT_UPLOAD_SELECT;
}>;

const clipField = (text: string, limit: number) =>
  text.length <= limit ? text : `${text.slice(0, limit)}${TRUNCATION_MARKER}`;

const labelledLine = (label: string, value: string, limit: number) => {
  const text = value.trim();

  return text.length === 0 ? [] : [`${label}: ${clipField(text, limit)}`];
};

const byPosition = Order.mapInput(
  Order.number,
  ({ position }: MemoryConversationAttachment) => position,
);

const toMemoryAttachment = (upload: MemoryAttachment): MemoryAttachment =>
  Struct.pick(upload, "derivative", "fileName", "fileSize", "id", "mimeType");

export const attachmentPending = ({ derivative }: MemoryAttachment) =>
  derivative === null || derivative.derivationRevision === PENDING_DERIVATION_REVISION;

const attachmentLines = ({ derivative, fileName, fileSize, id, mimeType }: MemoryAttachment) => {
  const image = assetKind(mimeType) === "image";
  const marker = assetMarker({
    id,
    kind: image ? "image" : "file",
    size: fileSize,
    title: fileName,
    type: mimeType,
  });

  if (derivative === null || derivative.derivationRevision === PENDING_DERIVATION_REVISION) {
    return [marker];
  }

  const { caption, extractedText, ocrText } = derivative;

  return [
    marker,
    ...labelledLine("caption", caption, MEMORY_ATTACHMENT_CAPTION_MAX_CHARS),
    ...(image
      ? labelledLine("text in image", ocrText, MEMORY_ATTACHMENT_OCR_MAX_CHARS)
      : labelledLine("document text", extractedText, MEMORY_ATTACHMENT_TEXT_MAX_CHARS)),
  ];
};

export const renderAttachmentBlock = (attachments: ReadonlyArray<MemoryAttachment>) =>
  Array.isEmptyReadonlyArray(attachments)
    ? ""
    : clipField(
        pipe(
          attachments,
          Array.take(MEMORY_MESSAGE_ATTACHMENTS_MAX),
          Array.flatMap(attachmentLines),
          Array.prepend(MEMORY_ATTACHMENT_BLOCK_HEADER),
          Array.join(LINE_SEPARATOR),
        ),
        MEMORY_MESSAGE_ATTACHMENTS_MAX_CHARS,
      );

export const withAttachmentBlock = (body: string, attachments: ReadonlyArray<MemoryAttachment>) => {
  const block = renderAttachmentBlock(attachments);

  if (block.length === 0) return body;

  const text = body.trim();

  return text.length === 0 ? block : `${text}${BLOCK_SEPARATOR}${block}`;
};

export const conversationAttachments = (
  attachments: ReadonlyArray<MemoryConversationAttachment> | undefined,
): ReadonlyArray<MemoryAttachment> =>
  pipe(
    attachments ?? [],
    Array.sort(byPosition),
    Array.filter(({ fileUpload }) => fileUpload.status === "Uploaded"),
    Array.map(({ fileUpload }) => toMemoryAttachment(fileUpload)),
  );

export interface MemoryAttachmentContent {
  readonly content: JSONContent;
  readonly key: string;
  readonly location: Extract<UploadLocation, "Comment" | "Post">;
  readonly locationId: string;
}

export interface LoadPostAttachmentsOptions {
  readonly contents: ReadonlyArray<MemoryAttachmentContent>;
  readonly organizationId: string;
}

const boundHere = (upload: MemoryAttachmentUpload, content: MemoryAttachmentContent) =>
  upload.uploadLocation === content.location && upload.locationId === content.locationId;

export const loadPostAttachments = Effect.fn("memory.sourceAttachments.loadPost")(function* ({
  contents,
  organizationId,
}: LoadPostAttachmentsOptions) {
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
  const uploads = Array.isNonEmptyReadonlyArray(assetIds)
    ? yield* db.fileUpload.findMany({
        where: {
          id: { in: [...assetIds] },
          status: "Uploaded",
          member: { organizationId },
          OR: Array.map(contents, ({ location, locationId }) => ({
            uploadLocation: location,
            locationId,
          })),
        },
        select: MEMORY_ATTACHMENT_UPLOAD_SELECT,
      })
    : Array.empty<MemoryAttachmentUpload>();
  const uploadsById = HashMap.fromIterable(
    Array.map(uploads, (upload) => [upload.id, upload] as const),
  );

  return HashMap.fromIterable(
    Array.map(
      refsByContent,
      ([content, refs]) =>
        [
          content.key,
          Array.filterMap(refs, ({ id }) =>
            pipe(
              HashMap.get(uploadsById, id),
              Option.filter((upload) => boundHere(upload, content)),
              Option.map(toMemoryAttachment),
            ),
          ),
        ] as const,
    ),
  );
});

export const attachmentsFor = (
  loaded: HashMap.HashMap<string, ReadonlyArray<MemoryAttachment>>,
  key: string,
): ReadonlyArray<MemoryAttachment> =>
  Option.getOrElse(HashMap.get(loaded, key), () => Array.empty<MemoryAttachment>());
