import type { FileUploadPartKind } from "@reintersect/database";
import type { DerivedPartKind } from "#assets/types";

const WIRE_PART_KINDS = {
  Page: "page",
  Sheet: "sheet",
  Slide: "slide",
  Section: "section",
  Segment: "segment",
} as const satisfies Record<FileUploadPartKind, DerivedPartKind>;

const STORED_PART_KINDS = {
  page: "Page",
  sheet: "Sheet",
  slide: "Slide",
  section: "Section",
  segment: "Segment",
} as const satisfies Record<DerivedPartKind, FileUploadPartKind>;

const MARKER_NOUNS = {
  Page: "page",
  Sheet: "sheet",
  Slide: "slide",
  Section: "section",
  Segment: "moment",
} as const satisfies Record<FileUploadPartKind, string>;

export const partKind = (kind: FileUploadPartKind) => WIRE_PART_KINDS[kind];

export const storedPartKind = (kind: DerivedPartKind) => STORED_PART_KINDS[kind];

export const partMarkerNoun = (kind: FileUploadPartKind) => MARKER_NOUNS[kind];
