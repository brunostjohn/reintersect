import type { VideoAttrs } from "@reintersect/tiptap/isomorphic";
import type { ChatAttachmentKind, VoiceRecording } from "./types";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { String } from "effect";

export const LONG_TEXT_ATTACHMENT_MIN_CHARS = 20_000;

const EXCERPT_MAX_CHARS = 120;

export interface UploadedFile {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly fileSize: number;
}

export interface FileDetails {
  readonly pages: number | null;
  readonly preview: string | null;
}

export const NO_FILE_DETAILS: FileDetails = { pages: null, preview: null };

export const needsFileDetails = (kind: ChatAttachmentKind) =>
  kind === "file" || kind === "longText";

export interface UploadNodeSource {
  readonly kind: ChatAttachmentKind;
  readonly voice?: Omit<VoiceRecording, "file">;
}

export const imageUploadNode = ({ id, fileName }: UploadedFile) => ({
  type: "image",
  attrs: { id, src: id, title: fileName, alt: fileName },
});

export const fileUploadNode = (
  { id, fileName, mimeType, fileSize }: UploadedFile,
  { pages, preview }: FileDetails,
) => ({
  type: "file",
  attrs: { id, title: fileName, type: mimeType, size: fileSize, pages, preview },
});

export const videoUploadNode = (attrs: VideoAttrs) => ({ type: "video", attrs });

export const voiceUploadNode = (
  { id, fileSize }: Pick<UploadedFile, "id" | "fileSize">,
  { durationMs, peaks, mimeType }: Omit<VoiceRecording, "file">,
) => voiceMemoNode({ id, durationMs, peaks, mimeType, size: fileSize });

export const uploadNodeFor = (
  { kind, voice }: UploadNodeSource,
  uploaded: UploadedFile,
  details: FileDetails,
) => {
  if (kind === "image") return imageUploadNode(uploaded);
  if (voice !== undefined) return voiceUploadNode(uploaded, voice);

  return fileUploadNode(uploaded, details);
};

export const isLongText = (text: string) => text.length >= LONG_TEXT_ATTACHMENT_MIN_CHARS;

export const summarizeLongText = (text: string) => {
  const lines = String.split(text, /\r?\n/);
  const firstLine = lines.map(String.trim).find(String.isNonEmpty) ?? "";

  return {
    excerpt:
      firstLine.length > EXCERPT_MAX_CHARS
        ? `${firstLine.slice(0, EXCERPT_MAX_CHARS)}…`
        : firstLine,
    lineCount: lines.length,
  };
};
