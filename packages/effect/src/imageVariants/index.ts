import { Array, Match, Option, Order, pipe } from "effect";
import {
  type FilePreviewKind,
  type FilePreviewKindOptions,
  filePreviewKind,
} from "#types/filePreviewKind";
import { arrayIf } from "#utils/arrayIf";
import {
  ATTACHMENT_IMAGE_WIDTHS,
  ATTACHMENT_MAX_WIDTH,
  type AttachmentPageVariantKeyOptions,
  type AttachmentVariantKeyOptions,
  type AttachmentVariantPrefixOptions,
  AVATAR_IMAGE_WIDTHS,
  AVATAR_JPEG_WIDTH,
  BANNER_IMAGE_WIDTHS,
  EMOJI_IMAGE_WIDTHS,
  type EntityImageContext,
  type EntityPlanOptions,
  type EntityVariantKeyOptions,
  FAVICON_IMAGE_WIDTHS,
  type ImageSourceSummary,
  type ImageVariantFormat,
  LINK_IMAGE_WIDTHS,
  MODEL_INPUT_MAX_WIDTH,
  PAGE_RENDER_MAX_WIDTH,
  PAGE_THUMBNAIL_WIDTH,
  type PlannedVariant,
  type PlanVariantsOptions,
  RASTER_IMAGE_MIME_TYPES,
  type SelectVariantOptions,
  TRANSFORMABLE_MIME_TYPES,
  type VariantFit,
  type WebFaviconKeyOptions,
  type WebPageImageKeyOptions,
} from "./types";

export * from "./types";

const APOLLO_CDN_PREFIX = "https://apollo.cdn.reintersect.com/";

const EXTERNAL_URL_PATTERN = /^https?:\/\//i;

const WEBP: ImageVariantFormat = "webp";

const WIDTH_FIT: VariantFit = "width";

const INSIDE_FIT: VariantFit = "inside";

const AVIF_AND_WEBP: readonly ImageVariantFormat[] = ["avif", WEBP];

const JPEG_ONLY: readonly ImageVariantFormat[] = ["jpeg"];

const CONTENT_HASH_KEY_LENGTH = 16;

const BY_WIDTH = Order.mapInput(Order.number, (variant: PlannedVariant) => variant.width);

const variantsAt = (widths: readonly number[], formats: readonly ImageVariantFormat[]) =>
  Array.flatMap(widths, (width) =>
    Array.map(formats, (format) => ({ width, format, animated: false, fit: WIDTH_FIT })),
  );

export const isRasterImageMimeType = (mimeType: string) =>
  Array.contains(RASTER_IMAGE_MIME_TYPES, mimeType.toLowerCase());

export const isTransformableMimeType = (mimeType: string) =>
  Array.contains(TRANSFORMABLE_MIME_TYPES, mimeType.toLowerCase());

export const hasRenderedPages = (kind: FilePreviewKind) => kind === "pdf" || kind === "iwork";

export const isTransformableFile = (file: FilePreviewKindOptions) =>
  isRasterImageMimeType(file.mimeType) || hasRenderedPages(filePreviewKind(file));

const trimLadder = (rungs: Array.NonEmptyReadonlyArray<number>, sourceWidth: number) =>
  pipe(
    rungs,
    Array.filter((rung) => rung < sourceWidth),
    Array.append(Math.min(sourceWidth, Array.lastNonEmpty(rungs))),
    Array.dedupe,
  );

export const attachmentWidths = (sourceWidth?: number) =>
  Option.match(Option.fromNullable(sourceWidth), {
    onNone: () => Array.fromIterable<number>(ATTACHMENT_IMAGE_WIDTHS),
    onSome: (width) => trimLadder(ATTACHMENT_IMAGE_WIDTHS, width),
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

const planLinkVariants = (source: ImageSourceSummary) =>
  Array.appendAll(
    variantsAt(trimLadder(LINK_IMAGE_WIDTHS, source.width), AVIF_AND_WEBP),
    variantsAt([modelInputWidth(source.width)], JPEG_ONLY),
  );

const faviconWidths = (sourceWidth: number) =>
  pipe(
    FAVICON_IMAGE_WIDTHS,
    Array.filter((rung) => rung <= sourceWidth),
    Array.match({
      onEmpty: () => [Array.headNonEmpty(FAVICON_IMAGE_WIDTHS)],
      onNonEmpty: (widths) => widths,
    }),
  );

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
      link: ({ source }) => planLinkVariants(source),
      favicon: ({ source }) => variantsAt(faviconWidths(source.width), [WEBP]),
    }),
  );

export const planPageVariants = (): readonly [PlannedVariant, PlannedVariant] => [
  { width: PAGE_THUMBNAIL_WIDTH, format: WEBP, animated: false, fit: INSIDE_FIT },
  { width: PAGE_RENDER_MAX_WIDTH, format: "jpeg", animated: false, fit: INSIDE_FIT },
];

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

export const attachmentPageVariantKey = ({ page, ...options }: AttachmentPageVariantKeyOptions) =>
  page < 1
    ? attachmentVariantKey(options)
    : `${attachmentVariantPrefix(options)}p${page}/w${options.width}.${options.format}`;

export const entityVariantKey = ({ originalKey, width, format }: EntityVariantKeyOptions) =>
  `${originalKey}__v/w${width}.${format}`;

export const allEntityVariantKeys = (originalKey: string, context: EntityImageContext) =>
  Array.map(planVariants({ context }), ({ width, format }) =>
    entityVariantKey({ originalKey, width, format }),
  );

export const allLinkVariantKeys = (originalKey: string, sourceWidth: number) =>
  Array.map(
    planVariants({ context: "link", source: { width: sourceWidth, animated: false } }),
    ({ width, format }) => entityVariantKey({ originalKey, width, format }),
  );

export const webPageImageKey = ({ webPageId, contentHash }: WebPageImageKeyOptions) =>
  `web/pages/${webPageId}/${contentHash.slice(0, CONTENT_HASH_KEY_LENGTH)}`;

export const webFaviconKey = ({ faviconId, contentHash }: WebFaviconKeyOptions) =>
  `web/favicons/${faviconId}/${contentHash.slice(0, CONTENT_HASH_KEY_LENGTH)}`;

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
