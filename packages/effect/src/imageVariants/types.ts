export const LADDER_REVISION = 1;

export const IMAGE_VARIANT_FORMATS = ["avif", "webp", "jpeg"] as const;

export type ImageVariantFormat = (typeof IMAGE_VARIANT_FORMATS)[number];

export const ATTACHMENT_IMAGE_WIDTHS = [320, 768, 1536, 2560] as const;

export const ATTACHMENT_MAX_WIDTH = 2560;

export const MODEL_INPUT_MAX_WIDTH = 1536;

export const AVATAR_IMAGE_WIDTHS = [64, 128, 256] as const;

export const AVATAR_JPEG_WIDTH = 128;

export const BANNER_IMAGE_WIDTHS = [512, 1024, 2048] as const;

export const VARIANT_CACHE_CONTROL = "public, max-age=31536000, immutable";

export const RASTER_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/apng",
] as const;

export type ImageLadderContext = "attachment" | "avatar" | "banner";

export type EntityImageContext = Exclude<ImageLadderContext, "attachment">;

export interface ImageSourceSummary {
  readonly width: number;
  readonly animated: boolean;
}

export interface PlannedVariant {
  readonly width: number;
  readonly format: ImageVariantFormat;
  readonly animated: boolean;
}

export interface AttachmentPlanOptions {
  readonly context: "attachment";
  readonly source: ImageSourceSummary;
}

export interface EntityPlanOptions {
  readonly context: EntityImageContext;
  readonly source?: ImageSourceSummary;
}

export type PlanVariantsOptions = AttachmentPlanOptions | EntityPlanOptions;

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

export interface EntityVariantKeyOptions {
  readonly originalKey: string;
  readonly width: number;
  readonly format: ImageVariantFormat;
}
