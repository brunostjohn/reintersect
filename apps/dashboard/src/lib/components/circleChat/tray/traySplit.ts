import type { MessageAttachmentView } from "$lib/components/agents/model";
import type { AttachmentTrayItem } from "$lib/components/circleChat/types";
import { documentFormat, filePreviewKind, presentationFormat } from "@reintersect/ui/file-preview";
import { Array } from "effect";
import { isVideoView } from "./trayLayout";

const SNAPSHOT_KINDS: ReadonlySet<string> = new Set(["pdf", "iwork", "spreadsheet"]);

export const hasFilePreview = (view: MessageAttachmentView) => {
  if (!view.downloadable) return false;

  const kind = filePreviewKind(view);

  if (kind === "document") return documentFormat(view) !== "unsupported";
  if (kind === "presentation") return presentationFormat(view) === "pptx";

  return SNAPSHOT_KINDS.has(kind);
};

type TrayItemOf<K extends AttachmentTrayItem["kind"]> = Extract<AttachmentTrayItem, { kind: K }>;

const isKind =
  <K extends AttachmentTrayItem["kind"]>(kind: K) =>
  (item: AttachmentTrayItem): item is TrayItemOf<K> =>
    item.kind === kind;

const viewsOf = (items: ReadonlyArray<AttachmentTrayItem>, kind: "media" | "file") =>
  Array.map(Array.filter(items, isKind(kind)), ({ view }) => view);

export const trayVoiceMemos = (items: ReadonlyArray<AttachmentTrayItem>) =>
  Array.filter(items, isKind("voice"));

export const splitTray = (items: ReadonlyArray<AttachmentTrayItem>) => {
  const [images, videos] = Array.partition(viewsOf(items, "media"), isVideoView);
  const [files, previews] = Array.partition(viewsOf(items, "file"), hasFilePreview);

  return { images, videos, docs: Array.filter(items, isKind("doc")), previews, files };
};
