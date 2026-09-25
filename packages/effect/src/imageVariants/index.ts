import { Array, Match, Option, Order, pipe } from "effect";
import { arrayIf } from "#utils/arrayIf";
import {
  ATTACHMENT_IMAGE_WIDTHS,
  ATTACHMENT_MAX_WIDTH,
  type AttachmentVariantKeyOptions,
  type AttachmentVariantPrefixOptions,
  AVATAR_IMAGE_WIDTHS,
  AVATAR_JPEG_WIDTH,
  BANNER_IMAGE_WIDTHS,
  EMOJI_IMAGE_WIDTHS,
  type EntityImageContext,
  type EntityPlanOptions,
  type EntityVariantKeyOptions,
  type ImageSourceSummary,
  type ImageVariantFormat,
  MODEL_INPUT_MAX_WIDTH,
  type PlannedVariant,
  type PlanVariantsOptions,
  RASTER_IMAGE_MIME_TYPES,
  type SelectVariantOptions,
  type VariantFit,
} from "./types";

export * from "./types";

const APOLLO_CDN_PREFIX = "https://apollo.cdn.reintersect.com/";

const EXTERNAL_URL_PATTERN = /^https?:\/\//i;

const WEBP: ImageVariantFormat = "webp";

const WIDTH_FIT: VariantFit = "width";

const INSIDE_FIT: VariantFit = "inside";

const AVIF_AND_WEBP: readonly ImageVariantFormat[] = ["avif", WEBP];

const JPEG_ONLY: readonly ImageVariantFormat[] = ["jpeg"];

const BY_WIDTH = Order.mapInput(Order.number, (variant: PlannedVariant) => variant.width);

const variantsAt = (widths: readonly number[], formats: readonly ImageVariantFormat[]) =>
  Array.flatMap(widths, (width) =>
    Array.map(formats, (format) => ({ width, format, animated: false, fit: WIDTH_FIT })),
  );

export const isRasterImageMimeType = (mimeType: string) =>
  Array.contains(RASTER_IMAGE_MIME_TYPES, mimeType.toLowerCase());

export const attachmentWidths = (sourceWidth?: number) =>
  Option.match(Option.fromNullable(sourceWidth), {
    onNone: () => Array.fromIterable<number>(ATTACHMENT_IMAGE_WIDTHS),
    onSome: (width) =>
      pipe(
        ATTACHMENT_IMAGE_WIDTHS,
        Array.filter((rung) => rung < width),
        Array.append(Math.min(width, ATTACHMENT_MAX_WIDTH)),
        Array.dedupe,
      ),
  });

export const modelInputWidth = (sourceWidth: number) =>
  Math.min(MODEL_INPUT_MAX_WIDTH, sourceWidth);

export const downloadWidth = (sourceWidth: number) => Math.min(sourceWidth, ATTACHMENT_MAX_WIDTH);

const planAttachmentVariants = (source: ImageSourceSummary) => {
  const widths = attachmentWidths(source.width);

  const ladder = Match.value(source.animated).pipe(
    Match.when(true, () =>
      Array.map(widths, (width) => ({ width, format: WEBP, animated: true, fit: WIDTH_FIT })),
    ),
    Match.when(false, () => variantsAt(widths, AVIF_AND_WEBP)),
    Match.exhaustive,
  );

  const jpegWidths = Array.dedupe([modelInputWidth(source.width), downloadWidth(source.width)]);

  return Array.appendAll(ladder, variantsAt(jpegWidths, JPEG_ONLY));
};

export const planVariants = (options: PlanVariantsOptions) =>
  Match.value(options).pipe(
    Match.discriminatorsExhaustive("context")({
      attachment: ({ source }) => planAttachmentVariants(source),
      avatar: () =>
        Array.appendAll(
          variantsAt(AVATAR_IMAGE_WIDTHS, [WEBP]),
          variantsAt([AVATAR_JPEG_WIDTH], JPEG_ONLY),
        ),
      banner: () => variantsAt(BANNER_IMAGE_WIDTHS, AVIF_AND_WEBP),
      emoji: ({ source }: EntityPlanOptions) =>
        Array.map(EMOJI_IMAGE_WIDTHS, (width) => ({
          width,
          format: WEBP,
          animated: source?.animated ?? false,
          fit: INSIDE_FIT,
        })),
    }),
  );

export const selectVariant = ({ plan, width, format }: SelectVariantOptions) => {
  const isCandidate = Array.some(plan, (variant) => variant.animated)
    ? (variant: PlannedVariant) => variant.animated && variant.format === WEBP
    : (variant: PlannedVariant) => variant.format === format;

  const candidates = pipe(plan, Array.filter(isCandidate), Array.sort(BY_WIDTH));

  return pipe(
    candidates,
    Array.findLast((variant) => variant.width <= width),
    Option.orElse(() => Array.head(candidates)),
  );
};

export const attachmentVariantPrefix = ({ orgId, fileUploadId }: AttachmentVariantPrefixOptions) =>
  `${orgId}/variants/${fileUploadId}/`;

export const attachmentVariantKey = ({ width, format, ...prefix }: AttachmentVariantKeyOptions) =>
  `${attachmentVariantPrefix(prefix)}w${width}.${format}`;

export const entityVariantKey = ({ originalKey, width, format }: EntityVariantKeyOptions) =>
  `${originalKey}__v/w${width}.${format}`;

export const allEntityVariantKeys = (originalKey: string, context: EntityImageContext) =>
  Array.map(planVariants({ context }), ({ width, format }) =>
    entityVariantKey({ originalKey, width, format }),
  );

export const cdnPrefixesForStage = (appStage: string) => [
  APOLLO_CDN_PREFIX,
  ...arrayIf(
    appStage !== "production",
    `https://${appStage}.apollo.cdn-internal.corp.reintersect.com/`,
  ),
];

export const stripKnownCdnPrefixes = (stored: string, prefixes: readonly string[]) =>
  pipe(
    prefixes,
    Array.findFirst((prefix) => stored.startsWith(prefix)),
    Option.map((prefix) => stored.slice(prefix.length)),
    Option.orElse(() =>
      Option.liftPredicate(stored, (candidate) => !EXTERNAL_URL_PATTERN.test(candidate)),
    ),
  );
