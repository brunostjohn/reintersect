import {
  ATTACHMENT_MAX_WIDTH,
  attachmentWidths,
  type ImageVariantFormat,
} from "@reintersect/effect/imageVariants";
import { Array, Option, pipe } from "effect";
import { API_URL } from "#svelte/nodes/utils.ts";
import { isUrl } from "./utils";

export const ATTACHMENT_THUMB_WIDTH = 320;
export const ATTACHMENT_THUMB_SRCSET_WIDTHS = [ATTACHMENT_THUMB_WIDTH, 768, 1536] as const;

type PictureSourceFormat = Exclude<ImageVariantFormat, "jpeg">;

const PICTURE_SOURCE_TYPES = {
  avif: "image/avif",
  webp: "image/webp",
} as const satisfies Record<PictureSourceFormat, string>;

export type AttachmentPictureSourceType = (typeof PICTURE_SOURCE_TYPES)[PictureSourceFormat];

export interface AttachmentPictureSource {
  readonly type: AttachmentPictureSourceType;
  readonly srcset: string;
}

export interface AttachmentPictureSources {
  readonly sources: readonly AttachmentPictureSource[];
  readonly src: string;
  readonly srcset: string;
  readonly sizes: string;
}

export interface AttachmentImageOptions {
  readonly fileUploadId: string;
  readonly title?: string | null;
}

export interface AttachmentVariantUrlOptions extends AttachmentImageOptions {
  readonly width: number;
  readonly format: ImageVariantFormat;
}

export interface AttachmentPageUrlOptions extends AttachmentVariantUrlOptions {
  readonly page: number;
}

export type AttachmentVariantResolver = (options: AttachmentVariantUrlOptions) => string;

export interface VariantSrcSetOptions extends AttachmentImageOptions {
  readonly variantUrl: AttachmentVariantResolver;
  readonly widths: readonly number[];
  readonly format: ImageVariantFormat;
}

export interface LargestVariantOptions extends AttachmentImageOptions {
  readonly variantUrl: AttachmentVariantResolver;
  readonly width?: number | null;
}

export interface AttachmentPictureSourcesOptions extends LargestVariantOptions {
  readonly animated?: boolean | null;
  readonly sizes: string;
}

export interface ImageColumnSegment {
  readonly maxViewport: number;
  readonly inset: number;
}

export type ImageColumn = readonly ImageColumnSegment[];

export interface AttachmentImageSizesOptions {
  readonly column: ImageColumn;
  readonly slotWidth: number;
}

export const PHONE_IMAGE_COLUMN: ImageColumn = [{ maxViewport: 767, inset: 32 }];

const FILE_UPLOAD_ID_PATTERN = /^[a-z0-9]+$/i;

export const isFileUploadSrc = (src: string | null | undefined): src is string =>
  !!src && FILE_UPLOAD_ID_PATTERN.test(src) && !isUrl(src);

export const attachmentVariantUrl = ({
  fileUploadId,
  title,
  width,
  format,
}: AttachmentVariantUrlOptions) => {
  const path = title ? `${fileUploadId}/${encodeURIComponent(title)}` : fileUploadId;
  const url = new URL(`${API_URL}/asset/image/${path}`);

  url.searchParams.set("w", String(width));
  url.searchParams.set("f", format);
  return url.href;
};

export const attachmentPageUrl = ({ page, ...options }: AttachmentPageUrlOptions) => {
  const url = new URL(attachmentVariantUrl(options));

  if (page > 0) url.searchParams.set("p", String(page));
  return url.href;
};

export const attachmentImageSizes = ({ column, slotWidth }: AttachmentImageSizesOptions) => {
  const width = Math.round(slotWidth);
  const lastNarrowSegment = Array.findFirstIndex(
    column,
    ({ maxViewport, inset }) => width + inset - 1 <= maxViewport,
  );
  const narrowSegments = Option.match(lastNarrowSegment, {
    onNone: () => column,
    onSome: (index) => Array.take(column, index + 1),
  });

  const conditions = Array.map(
    narrowSegments,
    ({ maxViewport, inset }) =>
      `(max-width: ${Math.min(maxViewport, width + inset - 1)}px) calc(100vw - ${inset}px)`,
  );

  return Array.join([...conditions, `${width}px`], ", ");
};

export const largestVariantUrl = ({ variantUrl, width, ...image }: LargestVariantOptions) =>
  variantUrl({
    ...image,
    width: pipe(
      Array.last(attachmentWidths(width || undefined)),
      Option.getOrElse(() => ATTACHMENT_MAX_WIDTH),
    ),
    format: "webp",
  });

export const variantSrcSet = ({ variantUrl, widths, format, ...image }: VariantSrcSetOptions) =>
  pipe(
    widths,
    Array.map(
      // i18n-ignore: srcset descriptor
      (width) => `${variantUrl({ ...image, width, format })} ${width}w`,
    ),
    Array.join(", "),
  );

export const buildAttachmentPictureSources = ({
  variantUrl,
  fileUploadId,
  title,
  width,
  animated,
  sizes,
}: AttachmentPictureSourcesOptions) => {
  const widths = attachmentWidths(width || undefined);

  const srcsetFor = (format: PictureSourceFormat) =>
    variantSrcSet({ variantUrl, fileUploadId, title, widths, format });

  const formats: readonly PictureSourceFormat[] = animated === true ? ["webp"] : ["avif", "webp"];

  const sources = Array.map(formats, (format) => ({
    type: PICTURE_SOURCE_TYPES[format],
    srcset: srcsetFor(format),
  }));

  return {
    sources,
    src: largestVariantUrl({ variantUrl, fileUploadId, title, width }),
    srcset: srcsetFor("webp"),
    sizes,
  } satisfies AttachmentPictureSources;
};

export const attachmentThumbUrl = (options: AttachmentImageOptions) =>
  attachmentVariantUrl({ ...options, width: ATTACHMENT_THUMB_WIDTH, format: "webp" });

export const attachmentThumbSrcSet = (options: AttachmentImageOptions) =>
  variantSrcSet({
    ...options,
    variantUrl: attachmentVariantUrl,
    widths: ATTACHMENT_THUMB_SRCSET_WIDTHS,
    format: "webp",
  });

export const attachmentViewerUrl = (options: AttachmentImageOptions) =>
  attachmentVariantUrl({ ...options, width: ATTACHMENT_MAX_WIDTH, format: "webp" });

export const attachmentFileUrl = ({ fileUploadId, title }: AttachmentImageOptions) => {
  const path = title ? `${fileUploadId}/${encodeURIComponent(title)}` : fileUploadId;

  return new URL(`${API_URL}/asset/file/${path}`).href;
};
