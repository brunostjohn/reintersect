import type { AttachmentTrayItem, MessageAttachmentView } from "@/components/chat/model/types";
import {
  type FilePreviewKind,
  filePreviewExtension,
  filePreviewKind,
  OOXML_PREFIX,
} from "@reintersect/effect/types/filePreviewKind";
import { Array, pipe, String } from "effect";
import { isVideoView } from "./trayLayout";

export type TrayFileItem =
  | { readonly kind: "doc"; readonly view: MessageAttachmentView; readonly excerpt: string | null }
  | { readonly kind: "preview"; readonly view: MessageAttachmentView }
  | { readonly kind: "file"; readonly view: MessageAttachmentView };

type TrayItemOf<K extends AttachmentTrayItem["kind"]> = Extract<AttachmentTrayItem, { kind: K }>;

const SNAPSHOT_KINDS: ReadonlySet<FilePreviewKind> = new Set(["pdf", "iwork", "spreadsheet"]);

const OPENDOCUMENT_TEXT = "application/vnd.oasis.opendocument.text";

const DOCUMENT_EXTENSIONS: ReadonlyArray<string> = ["docx", "dotx", "odt"];

const UNSUPPORTED_DOCUMENT_EXTENSIONS: ReadonlyArray<string> = ["doc", "rtf"];

const PRESENTATION_EXTENSIONS: ReadonlyArray<string> = ["pptx", "potx", "ppsx"];

const UNSUPPORTED_PRESENTATION_EXTENSIONS: ReadonlyArray<string> = ["ppt", "odp"];

const normalizedMimeType = (mimeType: string) =>
  pipe(mimeType, String.split(";"), Array.headNonEmpty, String.trim, String.toLowerCase);

const fileTraits = ({ fileName, mimeType }: MessageAttachmentView) => ({
  extension: filePreviewExtension(fileName),
  mimeType: normalizedMimeType(mimeType),
});

const hasDocumentPreview = (view: MessageAttachmentView) => {
  const { extension, mimeType } = fileTraits(view);

  if (UNSUPPORTED_DOCUMENT_EXTENSIONS.includes(extension)) return false;
  if (DOCUMENT_EXTENSIONS.includes(extension)) return true;

  return mimeType.startsWith(`${OOXML_PREFIX}wordprocessingml.`) || mimeType === OPENDOCUMENT_TEXT;
};

const hasPresentationPreview = (view: MessageAttachmentView) => {
  const { extension, mimeType } = fileTraits(view);

  if (UNSUPPORTED_PRESENTATION_EXTENSIONS.includes(extension)) return false;
  if (PRESENTATION_EXTENSIONS.includes(extension)) return true;

  return mimeType.startsWith(`${OOXML_PREFIX}presentationml.`);
};

export const hasFilePreview = (view: MessageAttachmentView) => {
  if (!view.downloadable) return false;

  const kind = filePreviewKind(view);

  if (kind === "document") return hasDocumentPreview(view);
  if (kind === "presentation") return hasPresentationPreview(view);

  return SNAPSHOT_KINDS.has(kind);
};

const isKind =
  <K extends AttachmentTrayItem["kind"]>(kind: K) =>
  (item: AttachmentTrayItem): item is TrayItemOf<K> =>
    item.kind === kind;

const viewsOf = (items: ReadonlyArray<AttachmentTrayItem>, kind: "media" | "file") =>
  Array.map(Array.filter(items, isKind(kind)), ({ view }) => view);

export const splitTray = (items: ReadonlyArray<AttachmentTrayItem>) => {
  const [images, videos] = Array.partition(viewsOf(items, "media"), isVideoView);
  const [files, previews] = Array.partition(viewsOf(items, "file"), hasFilePreview);
  const docs = Array.filter(items, isKind("doc"));

  return {
    images,
    videos,
    tiles: [
      ...docs,
      ...Array.map(previews, (view): TrayFileItem => ({ kind: "preview", view })),
      ...Array.map(files, (view): TrayFileItem => ({ kind: "file", view })),
    ],
  };
};
