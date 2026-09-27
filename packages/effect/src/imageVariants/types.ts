export const LADDER_REVISION = 1;

export const IMAGE_VARIANT_FORMATS = ["avif", "webp", "jpeg"] as const;

export type ImageVariantFormat = (typeof IMAGE_VARIANT_FORMATS)[number];

export const ATTACHMENT_IMAGE_WIDTHS = [320, 768, 1536, 2560] as const;

export const ATTACHMENT_MAX_WIDTH = 2560;

export const MODEL_INPUT_MAX_WIDTH = 1536;

export const RENDERED_PAGES_MAX = 12;

export const PAGE_RENDER_MAX_WIDTH = 1536;

export const PAGE_THUMBNAIL_WIDTH = 320;

export const AVATAR_IMAGE_WIDTHS = [64, 128, 256] as const;

export const AVATAR_JPEG_WIDTH = 128;

export const BANNER_IMAGE_WIDTHS = [512, 1024, 2048] as const;

export const EMOJI_IMAGE_WIDTHS = [32, 64, 128] as const;

export const CUSTOM_EMOJI_MAX_BYTES = 2 * 1024 * 1024;
export const LINK_IMAGE_WIDTHS = [320, 768, 1536] as const;

export const FAVICON_IMAGE_WIDTHS = [32, 64] as const;

export const VARIANT_CACHE_CONTROL = "public, max-age=31536000, immutable";

export const RASTER_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/apng",
] as const;

export const TRANSFORMABLE_MIME_TYPES = [...RASTER_IMAGE_MIME_TYPES, "application/pdf"] as const;

export type RasterImageMimeType = (typeof RASTER_IMAGE_MIME_TYPES)[number];

export type VariantFit = "width" | "inside";

export type EntityImageContext = "avatar" | "banner" | "emoji";

export type WebImageContext = "link" | "favicon";

export type ImageLadderContext = "attachment" | EntityImageContext | WebImageContext;

export interface ImageSourceSummary {
  readonly width: number;
  readonly animated: boolean;
}

export interface PlannedVariant {
  readonly width: number;
  readonly format: ImageVariantFormat;
  readonly animated: boolean;
  readonly fit: VariantFit;
}

export interface AttachmentPlanOptions {
  readonly context: "attachment";
  readonly source: ImageSourceSummary;
}

export interface EntityPlanOptions {
  readonly context: EntityImageContext;
  readonly source?: ImageSourceSummary;
}

export interface LinkPlanOptions {
  readonly context: "link";
  readonly source: ImageSourceSummary;
}

export interface FaviconPlanOptions {
  readonly context: "favicon";
  readonly source: ImageSourceSummary;
}

export type PlanVariantsOptions =
  | AttachmentPlanOptions
  | EntityPlanOptions
  | LinkPlanOptions
  | FaviconPlanOptions;

export interface SelectVariantOptions {
  readonly plan: readonly PlannedVariant[];
  readonly width: number;
  readonly format: ImageVariantFormat;
}

export interface AttachmentVariantPrefixOptions {
  readonly orgId: string;
  readonly fileUploadId: string;
}

export interface AttachmentVariantKeyOptions extends AttachmentVariantPrefixOptions {
  readonly width: number;
  readonly format: ImageVariantFormat;
}

export interface AttachmentPageVariantKeyOptions extends AttachmentVariantKeyOptions {
  readonly page: number;
}

export interface EntityVariantKeyOptions {
  readonly originalKey: string;
  readonly width: number;
  readonly format: ImageVariantFormat;
}

export interface WebPageImageKeyOptions {
  readonly webPageId: string;
  readonly contentHash: string;
}

export interface WebFaviconKeyOptions {
  readonly faviconId: string;
  readonly contentHash: string;
}
