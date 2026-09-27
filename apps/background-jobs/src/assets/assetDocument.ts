import type { FileUpload } from "@reintersect/database";
import type { AssetSource, AssetsIndexDocument } from "@reintersect/effect/types";
import { Match, Schema } from "effect";

export const TEXT_ASSET_MAX_BYTES = 256 * 1024;

const TEXT_ASSET_MIME_TYPES: ReadonlyArray<string> = [
  "application/json",
  "application/xml",
  "application/x-yaml",
  "application/yaml",
  "application/toml",
  "application/javascript",
  "application/typescript",
  "application/x-sh",
];

const OCR_EMBEDDING_CHARS = 1024;
const EXTRACTED_EMBEDDING_CHARS = 2560;
const EMBEDDING_TEXT_MAX_CHARS = 4096;

export const AssetKind = Schema.Literal("image", "pdf", "text", "video", "other");

export type AssetKind = typeof AssetKind.Type;

const isTextMimeType = (mimeType: string) =>
  mimeType.startsWith("text/") || TEXT_ASSET_MIME_TYPES.includes(mimeType);

export const assetKind = (mimeType: string) =>
  Match.value(mimeType).pipe(
    Match.when(
      (value) => value.startsWith("image/"),
      () => "image" as const,
    ),
    Match.when("application/pdf", () => "pdf" as const),
    Match.when(isTextMimeType, () => "text" as const),
    Match.when(
      (value) => value.toLowerCase().startsWith("video/"),
      () => "video" as const,
    ),
    Match.orElse(() => "other" as const),
  );

export interface AssetDerivedText {
  readonly caption: string;
  readonly embeddingText: string;
  readonly extractedText: string;
  readonly ocrText: string;
}

const EMPTY_ASSET_TEXT: AssetDerivedText = {
  caption: "",
  embeddingText: "",
  extractedText: "",
  ocrText: "",
};

export type AssetEmbeddingTextOptions = Pick<FileUpload, "fileName"> &
  Omit<AssetDerivedText, "embeddingText">;

export const assetEmbeddingText = ({
  caption,
  extractedText,
  fileName,
  ocrText,
}: AssetEmbeddingTextOptions) =>
  [
    `${fileName}.`,
    caption,
    ocrText.slice(0, OCR_EMBEDDING_CHARS),
    extractedText.slice(0, EXTRACTED_EMBEDDING_CHARS),
  ]
    .join(" ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, EMBEDDING_TEXT_MAX_CHARS);

export interface AssetSourceFields extends Pick<FileUpload, "uploadLocation"> {
  readonly agentConversationAttachment: object | null;
}

export const assetSourceOf = ({
  agentConversationAttachment,
  uploadLocation,
}: AssetSourceFields): AssetSource | undefined => {
  if (uploadLocation === "Post") return "post";
  if (uploadLocation === "Comment") return "reply";
  if (agentConversationAttachment !== null) return "agent_conversation";

  return undefined;
};

interface CircleAssetLocation {
  readonly orgId: string;
  readonly postId: string;
  readonly teamId: string;
}

export type AssetLocation =
  | (CircleAssetLocation & { readonly source: "post" })
  | (CircleAssetLocation & {
      readonly commentId: string;
      readonly commentParentId: string | null;
      readonly source: "reply";
    })
  | {
      readonly conversationId: string;
      readonly orgId: string;
      readonly ownerMemberId: string;
      readonly sharedWithCircles: ReadonlyArray<string>;
      readonly sharedWithMembers: ReadonlyArray<string>;
      readonly source: "agent_conversation";
    };

const locationFields = (location: AssetLocation) =>
  Match.value(location).pipe(
    Match.discriminatorsExhaustive("source")({
      post: ({ postId, source, teamId }) => ({
        postId,
        sharedWithCircles: [],
        sharedWithMembers: [],
        source,
        teamId,
      }),
      reply: ({ commentId, commentParentId, postId, source, teamId }) => ({
        commentId,
        ...(commentParentId === null ? {} : { commentParentId }),
        postId,
        sharedWithCircles: [],
        sharedWithMembers: [],
        source,
        teamId,
      }),
      agent_conversation: ({
        conversationId,
        ownerMemberId,
        sharedWithCircles,
        sharedWithMembers,
        source,
      }) => ({ conversationId, ownerMemberId, sharedWithCircles, sharedWithMembers, source }),
    }),
  );

export interface BuildAssetDocumentOptions {
  readonly durationMs?: number;
  readonly location: AssetLocation;
  readonly text: AssetDerivedText | null;
  readonly thumbnailUrl: string | undefined;
  readonly upload: Pick<
    FileUpload,
    "createdAt" | "fileName" | "fileSize" | "id" | "memberId" | "mimeType"
  >;
}

export const buildAssetDocument = ({
  durationMs,
  location,
  text,
  thumbnailUrl,
  upload,
}: BuildAssetDocumentOptions): AssetsIndexDocument => {
  const { caption, embeddingText, extractedText, ocrText } = text ?? EMPTY_ASSET_TEXT;

  return {
    ...locationFields(location),
    ...(thumbnailUrl === undefined ? {} : { thumbnailUrl }),
    ...(durationMs === undefined ? {} : { durationMs }),
    authorMemberId: upload.memberId,
    caption,
    createdAt: Math.floor(upload.createdAt.getTime() / 1000),
    embeddingText,
    extractedText,
    fileName: upload.fileName,
    fileSize: upload.fileSize,
    id: upload.id,
    kind: assetKind(upload.mimeType),
    mimeType: upload.mimeType,
    ocrText,
    orgId: location.orgId,
  };
};
