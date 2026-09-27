import type { FileUploadPartKind } from "@reintersect/database";

export interface DocumentSummaryPart {
  readonly charCount: number;
  readonly index: number;
  readonly kind: FileUploadPartKind;
  readonly label: string;
  readonly text: string;
}

export interface DocumentSummaryInputOptions {
  readonly fileName: string;
  readonly mimeType: string;
  readonly parts: ReadonlyArray<DocumentSummaryPart>;
}
