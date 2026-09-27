import type { FileUpload, Prisma } from "@reintersect/database";
import type { Option } from "effect";
import type { PartMeta } from "#assets/partMeta";

export type DerivableUpload = Pick<
  FileUpload,
  "bucket" | "fileName" | "fileSize" | "id" | "mimeType" | "objectUrl" | "width"
> & {
  readonly derivative: Prisma.FileUploadDerivativeModel | null;
  readonly member: { readonly organizationId: string };
};

export type DerivedPartKind = "page" | "sheet" | "slide" | "section" | "segment";

export interface DerivedPart {
  readonly kind: DerivedPartKind;
  readonly index: number;
  readonly label: string;
  readonly text: string;
  readonly charCount: number;
  readonly figureHeavy: boolean;
  readonly ocr: boolean;
  readonly meta: Option.Option<PartMeta>;
}

export interface ExtractedDocument {
  readonly text: string;
  readonly parts: ReadonlyArray<DerivedPart>;
}

export interface DerivedParts {
  readonly caption: string;
  readonly extractedText: string;
  readonly ocrText: string;
  readonly settled: boolean;
  readonly thumbnailKey: Option.Option<string>;
  readonly parts: ReadonlyArray<DerivedPart>;
  readonly pageCount: Option.Option<number>;
}
