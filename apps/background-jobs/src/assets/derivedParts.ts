import type { FileUpload, Prisma } from "@reintersect/database";
import { Option } from "effect";

export type DerivableUpload = Pick<
  FileUpload,
  "bucket" | "fileName" | "fileSize" | "id" | "mimeType" | "objectUrl" | "width"
> & {
  readonly derivative: Prisma.FileUploadDerivativeModel | null;
  readonly member: { readonly organizationId: string };
};

export interface DerivedParts {
  readonly caption: string;
  readonly extractedText: string;
  readonly ocrText: string;
  readonly settled: boolean;
  readonly thumbnailKey: Option.Option<string>;
}

export const EMPTY_PARTS: DerivedParts = {
  caption: "",
  extractedText: "",
  ocrText: "",
  settled: true,
  thumbnailKey: Option.none(),
};

export const PENDING_PARTS: DerivedParts = { ...EMPTY_PARTS, settled: false };

export const assetThumbnailKey = (upload: Pick<DerivableUpload, "id" | "member">) =>
  `${upload.member.organizationId}/thumbs/${upload.id}.jpg`;
