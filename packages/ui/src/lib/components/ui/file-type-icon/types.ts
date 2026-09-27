import type { Option } from "effect";

export type FileTypeCategory =
  | "pdf"
  | "document"
  | "spreadsheet"
  | "presentation"
  | "image"
  | "video"
  | "audio"
  | "font"
  | "archive"
  | "code"
  | "data"
  | "text"
  | "design"
  | "ebook"
  | "disk"
  | "database"
  | "calendar"
  | "contact"
  | "mail"
  | "model"
  | "generic";

export type FileTypeTone =
  | "red"
  | "blue"
  | "green"
  | "orange"
  | "violet"
  | "indigo"
  | "pink"
  | "teal"
  | "amber"
  | "cyan"
  | "slate"
  | "fuchsia"
  | "zinc"
  | "sky"
  | "lime";

export interface FileTypeIconOptions {
  readonly fileName: string;
  readonly mimeType?: string;
}

export interface FileTypeIconInfo {
  readonly category: FileTypeCategory;
  readonly label: Option.Option<string>;
  readonly tone: FileTypeTone;
}

export interface FileTypeToneColors {
  readonly light: string;
  readonly dark: string;
}
