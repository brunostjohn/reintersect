import type { FileUploadStatus, Prisma, UploadLocation } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { TranscriptCue } from "#assets/videoTranscript";
import { PrismaService } from "@reintersect/database";
import { assetMarker } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Match, Option, Order, pipe, Struct } from "effect";
import { assetMediaCategory } from "#assets/assetDocument";
import { attachmentRefs } from "#assets/attachmentRefs";
import { PENDING_DERIVATION_REVISION } from "#assets/deriveAsset";
import { renderTranscriptLines } from "#assets/videoTranscript";

export const MEMORY_ATTACHMENT_CAPTION_MAX_CHARS = 400;
export const MEMORY_ATTACHMENT_OCR_MAX_CHARS = 1024;
export const MEMORY_ATTACHMENT_TEXT_MAX_CHARS = 2560;
export const MEMORY_ATTACHMENT_SHORT_SUMMARY_MAX_CHARS = 400;
export const MEMORY_ATTACHMENT_SUMMARY_MAX_CHARS = 1200;
export const MEMORY_MESSAGE_ATTACHMENTS_MAX = 6;
export const MEMORY_MESSAGE_ATTACHMENTS_MAX_CHARS = 8000;
export const MEMORY_ATTACHMENT_TRANSCRIPT_CUES_MAX = 200;

export const MEMORY_ATTACHMENT_BLOCK_HEADER = "[attachments shared with this message]";

const TRUNCATION_MARKER = " [truncated]";
const TRANSCRIPT_CONTINUES = "… transcript continues";
const LINE_SEPARATOR = "\n";
const BLOCK_SEPARATOR = "\n\n";

export interface MemoryAttachmentDerivative {
  readonly caption: string;
  readonly derivationRevision: number;
  readonly extractedText: string;
  readonly ocrText: string;
  readonly summaryShort: string;
  readonly summaryText: string;
}

export interface MemoryVoiceMemo {
  readonly pending: boolean;
}

export interface MemoryAttachment {
  readonly derivative: MemoryAttachmentDerivative | null;
  readonly fileName: string;
  readonly fileSize: number;
  readonly id: string;
  readonly mimeType: string;
  readonly transcriptCues: ReadonlyArray<TranscriptCue>;
  readonly transcriptPending: boolean;
  readonly videoDurationMs: number | null;
  readonly voiceMemo: MemoryVoiceMemo | null;
}

export const MEMORY_ATTACHMENT_VIDEO_SELECT = {
  durationMs: true,
  status: true,
  transcriptStatus: true,
  cues: {
    orderBy: { seq: "asc" },
    select: { startMs: true, endMs: true, text: true },
    take: MEMORY_ATTACHMENT_TRANSCRIPT_CUES_MAX + 1,
  },
} satisfies Prisma.VideoAssetSelect;

type MemoryAttachmentVideo = Prisma.VideoAssetGetPayload<{
  select: typeof MEMORY_ATTACHMENT_VIDEO_SELECT;
}>;

const MEMORY_ATTACHMENT_VOICE_MEMO_SELECT = { status: true } satisfies Prisma.VoiceMemoSelect;

type MemoryAttachmentVoiceMemo = Prisma.VoiceMemoGetPayload<{
  select: typeof MEMORY_ATTACHMENT_VOICE_MEMO_SELECT;
}>;

interface MemoryAttachmentSource {
  readonly derivative: MemoryAttachmentDerivative | null;
  readonly fileName: string;
  readonly fileSize: number;
  readonly id: string;
  readonly mimeType: string;
  readonly videoAsset: MemoryAttachmentVideo | null;
  readonly voiceMemo?: MemoryAttachmentVoiceMemo | null;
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
    readonly videoAsset: MemoryAttachmentVideo | null;
  };
}

export const MEMORY_ATTACHMENT_DERIVATIVE_SELECT = {
  caption: true,
  derivationRevision: true,
  extractedText: true,
  ocrText: true,
  summaryShort: true,
  summaryText: true,
} satisfies Prisma.FileUploadDerivativeSelect;

const MEMORY_ATTACHMENT_UPLOAD_SELECT = {
  id: true,
  fileName: true,
  mimeType: true,
  fileSize: true,
  uploadLocation: true,
  locationId: true,
  derivative: { select: MEMORY_ATTACHMENT_DERIVATIVE_SELECT },
  videoAsset: { select: MEMORY_ATTACHMENT_VIDEO_SELECT },
  voiceMemo: { select: MEMORY_ATTACHMENT_VOICE_MEMO_SELECT },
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

const toMemoryAttachment = ({
  videoAsset,
  voiceMemo,
  ...upload
}: MemoryAttachmentSource): MemoryAttachment => ({
  ...Struct.pick(upload, "derivative", "fileName", "fileSize", "id", "mimeType"),
  transcriptCues: videoAsset?.transcriptStatus === "Ready" ? videoAsset.cues : [],
  transcriptPending: videoAsset?.transcriptStatus === "Pending" && videoAsset.status !== "Errored",
  videoDurationMs: videoAsset?.durationMs ?? null,
  voiceMemo: Option.getOrNull(
    Option.map(Option.fromNullable(voiceMemo), ({ status }) => ({
      pending: status === "pending" || status === "transcribing",
    })),
  ),
});

const derivativePending = (derivative: MemoryAttachmentDerivative | null) =>
  derivative === null || derivative.derivationRevision === PENDING_DERIVATION_REVISION;

const fileAttachmentPending = ({
  derivative,
  fileName,
  mimeType,
  transcriptPending,
}: MemoryAttachment) =>
  assetMediaCategory({ fileName, mimeType }) === "video"
    ? transcriptPending
    : derivativePending(derivative);

export const attachmentPending = (attachment: MemoryAttachment) =>
  Option.match(Option.fromNullable(attachment.voiceMemo), {
    onNone: () => fileAttachmentPending(attachment),
    onSome: ({ pending }) => pending,
  });

const transcriptLines = (cues: ReadonlyArray<TranscriptCue>) => {
  const { text, truncatedAtMs } = renderTranscriptLines({
    cues: Array.take(cues, MEMORY_ATTACHMENT_TRANSCRIPT_CUES_MAX),
    fromMs: 0,
    toMs: Number.POSITIVE_INFINITY,
    maxBytes: MEMORY_ATTACHMENT_TEXT_MAX_CHARS,
  });

  if (text.length === 0) return [];

  const continues =
    Option.isSome(truncatedAtMs) || cues.length > MEMORY_ATTACHMENT_TRANSCRIPT_CUES_MAX;

  return [`transcript: ${text}`, ...(continues ? [TRANSCRIPT_CONTINUES] : [])];
};

const derivativeLines = (derivative: MemoryAttachmentDerivative | null, image: boolean) => {
  if (derivative === null || derivative.derivationRevision === PENDING_DERIVATION_REVISION) {
    return [];
  }

  const { caption, extractedText, ocrText, summaryShort, summaryText } = derivative;
  const summarised = summaryShort.trim().length > 0 || summaryText.trim().length > 0;

  return [
    ...labelledLine("caption", caption, MEMORY_ATTACHMENT_CAPTION_MAX_CHARS),
    ...Match.value({ image, summarised }).pipe(
      Match.when({ image: true }, () =>
        labelledLine("text in image", ocrText, MEMORY_ATTACHMENT_OCR_MAX_CHARS),
      ),
      Match.when({ summarised: true }, () => [
        ...labelledLine("summary", summaryShort, MEMORY_ATTACHMENT_SHORT_SUMMARY_MAX_CHARS),
        ...labelledLine("document summary", summaryText, MEMORY_ATTACHMENT_SUMMARY_MAX_CHARS),
      ]),
      Match.orElse(() =>
        labelledLine("document text", extractedText, MEMORY_ATTACHMENT_TEXT_MAX_CHARS),
      ),
    ),
  ];
};

const attachmentLines = ({
  derivative,
  fileName,
  fileSize,
  id,
  mimeType,
  transcriptCues,
  videoDurationMs,
}: MemoryAttachment) => {
  const kind = assetMediaCategory({ fileName, mimeType });
  const marker = assetMarker({
    durationMs: videoDurationMs,
    id,
    kind: kind === "image" || kind === "video" ? kind : "file",
    size: fileSize,
    title: fileName,
    type: mimeType,
  });

  return [
    marker,
    ...Match.value(kind).pipe(
      Match.when("video", () => transcriptLines(transcriptCues)),
      Match.orElse(() => derivativeLines(derivative, kind === "image")),
    ),
  ];
};

const renderedInline = ({ voiceMemo }: MemoryAttachment) => voiceMemo !== null;

export const renderAttachmentBlock = (attachments: ReadonlyArray<MemoryAttachment>) =>
  pipe(
    Array.filter(attachments, (attachment) => !renderedInline(attachment)),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.match({
      onNone: () => "",
      onSome: (shown) =>
        clipField(
          pipe(
            shown,
            Array.take(MEMORY_MESSAGE_ATTACHMENTS_MAX),
            Array.flatMap(attachmentLines),
            Array.prepend(MEMORY_ATTACHMENT_BLOCK_HEADER),
            Array.join(LINE_SEPARATOR),
          ),
          MEMORY_MESSAGE_ATTACHMENTS_MAX_CHARS,
        ),
    }),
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
