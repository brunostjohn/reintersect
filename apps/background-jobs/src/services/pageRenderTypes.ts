import type { PlannedVariant } from "@reintersect/effect/imageVariants";

export interface EnsurePageRenderOptions {
  readonly fileUploadId: string;
  readonly page: number;
}

export interface PageRenderFile {
  readonly bucket: string;
  readonly fileName: string;
  readonly id: string;
  readonly member: { readonly organizationId: string };
  readonly mimeType: string;
  readonly objectUrl: string;
  readonly pageCount: number | null;
}

export interface EncodePageVariantOptions {
  readonly file: PageRenderFile;
  readonly page: number;
  readonly planned: PlannedVariant;
  readonly source: Uint8Array;
}
