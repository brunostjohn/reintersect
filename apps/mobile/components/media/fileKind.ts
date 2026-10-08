import type { LucideIcon } from "lucide-react-native";
import type { FilePreviewKind } from "./types";
import { Array, Option } from "effect";
import {
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
} from "lucide-react-native";

const PAGED_MIME_PREFIXES = ["application/pdf", "application/vnd."];

const ICON_BY_MIME_PREFIX: ReadonlyArray<readonly [string, LucideIcon]> = [
  ["application/pdf", FileText],
  ["application/zip", FileArchive],
  ["application/vnd.ms-excel", FileSpreadsheet],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml", FileSpreadsheet],
  ["application/vnd.openxmlformats-officedocument.presentationml", Presentation],
  ["image/", FileImage],
  ["video/", FileVideo],
  ["audio/", FileAudio],
  ["text/", FileText],
];

const EXTENSION_PATTERN = /\.([a-z0-9]{1,5})$/i;
const SHORT_SUBTYPE_PATTERN = /^[a-z0-9]{1,5}$/i;

export const filePreviewKind = (mimeType: string): FilePreviewKind => {
  if (mimeType.startsWith("image/")) return "image";
  if (PAGED_MIME_PREFIXES.some((prefix) => mimeType.startsWith(prefix))) return "pages";
  return "other";
};

export const fileIcon = (mimeType: string) =>
  Option.match(
    Array.findFirst(ICON_BY_MIME_PREFIX, ([prefix]) => mimeType.startsWith(prefix)),
    {
      onNone: (): LucideIcon => File,
      onSome: ([, icon]) => icon,
    },
  );

interface FileTypeTagOptions {
  fileName: string;
  mimeType: string;
}

export const fileTypeTag = ({ fileName, mimeType }: FileTypeTagOptions) => {
  const extension = fileName.match(EXTENSION_PATTERN)?.[1];
  if (extension) return extension.toUpperCase();

  const subtype = mimeType.split("/")[1] ?? "";
  return SHORT_SUBTYPE_PATTERN.test(subtype) ? subtype.toUpperCase() : null;
};
