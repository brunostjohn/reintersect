import type { FileTypeCategory } from "./types.ts";
import BookText from "@lucide/svelte/icons/book-text";
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import Database from "@lucide/svelte/icons/database";
import File from "@lucide/svelte/icons/file";
import FileArchive from "@lucide/svelte/icons/file-archive";
import FileAudio from "@lucide/svelte/icons/file-audio";
import FileAxis3d from "@lucide/svelte/icons/file-axis-3d";
import FileBox from "@lucide/svelte/icons/file-box";
import FileCode from "@lucide/svelte/icons/file-code";
import FileImage from "@lucide/svelte/icons/file-image";
import FileJson from "@lucide/svelte/icons/file-json";
import FilePen from "@lucide/svelte/icons/file-pen";
import FileSpreadsheet from "@lucide/svelte/icons/file-spreadsheet";
import FileText from "@lucide/svelte/icons/file-text";
import FileType from "@lucide/svelte/icons/file-type";
import FileUser from "@lucide/svelte/icons/file-user";
import FileVideo from "@lucide/svelte/icons/file-video";
import Mail from "@lucide/svelte/icons/mail";
import Presentation from "@lucide/svelte/icons/presentation";

export const ICON_BY_CATEGORY: Readonly<Record<FileTypeCategory, typeof File>> = {
  pdf: FileText,
  document: FileText,
  text: FileText,
  spreadsheet: FileSpreadsheet,
  presentation: Presentation,
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  font: FileType,
  archive: FileArchive,
  code: FileCode,
  data: FileJson,
  design: FilePen,
  ebook: BookText,
  disk: FileBox,
  database: Database,
  calendar: CalendarDays,
  contact: FileUser,
  mail: Mail,
  model: FileAxis3d,
  generic: File,
};
