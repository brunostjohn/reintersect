import type { FileUpload } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import {
  attachmentPageVariantKey,
  attachmentVariantKey,
  entityVariantKey,
  IMAGE_VARIANT_FORMATS,
  type ImageVariantFormat,
  isTransformableFile,
  isTransformableMimeType,
  LADDER_REVISION,
  type PlannedVariant,
  planPageVariants,
  planVariants,
  selectVariant,
} from "@reintersect/effect/imageVariants";
import { Array, Effect, Either, Match, Option, pipe, Schema } from "effect";

const VARIANT_BUCKET = "aphrodite";

const FAVICON_FORMAT: ImageVariantFormat = "webp";

export const VariantSelectorSchema = Schema.Struct({
  width: Schema.propertySignature(
    Schema.NumberFromString.pipe(Schema.int(), Schema.positive()),
  ).pipe(Schema.fromKey("w")),
  format: Schema.propertySignature(Schema.Literal(...IMAGE_VARIANT_FORMATS)).pipe(
    Schema.fromKey("f"),
  ),
  page: Schema.optional(Schema.NumberFromString.pipe(Schema.int(), Schema.nonNegative())).pipe(
    Schema.fromKey("p"),
  ),
});

export type VariantSelector = typeof VariantSelectorSchema.Type;

export const requestedVariantSelector = Effect.fn("asset.requestedVariantSelector")(function* (
  query: string | undefined,
) {
  const params = new URLSearchParams(query);
  const page = params.get("p");
  const requested = {
    w: params.get("w"),
    f: params.get("f"),
    ...(page === null ? {} : { p: page }),
  };

  if (requested.w === null && requested.f === null && page === null)
    return Option.none<VariantSelector>();

  const selector = yield* Schema.decodeUnknown(VariantSelectorSchema)(requested).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new NotFoundError({ message: "Asset not found" })),
    ),
  );

  return Option.some(selector);
});

interface ResolveAttachmentVariantOptions {
  readonly fileUpload: Pick<
    FileUpload,
    | "id"
    | "bucket"
    | "objectUrl"
    | "fileName"
    | "mimeType"
    | "renderedPageCount"
    | "width"
    | "imageAnimated"
    | "transformStatus"
    | "transformRevision"
  >;
  readonly orgId: string;
  readonly selector: Option.Option<VariantSelector>;
}

export const resolveAttachmentVariant = ({
  fileUpload,
  orgId,
  selector,
}: ResolveAttachmentVariantOptions) => {
  const original = (pending: boolean) => ({
    key: fileUpload.objectUrl,
    bucket: fileUpload.bucket,
    original: true,
    pending,
  });

  const hasCurrentLadder =
    fileUpload.transformStatus === "Completed" && fileUpload.transformRevision === LADDER_REVISION;

  const ladderRung = (requested: VariantSelector) =>
    pipe(
      Option.fromNullable(fileUpload.width),
      Option.flatMap((sourceWidth) =>
        selectVariant({
          plan: planVariants({
            context: "attachment",
            source: { width: sourceWidth, animated: fileUpload.imageAnimated === true },
          }),
          width: requested.width,
          format: requested.format,
        }),
      ),
      Option.map(({ width, format }) => ({
        key: attachmentVariantKey({ orgId, fileUploadId: fileUpload.id, width, format }),
        bucket: VARIANT_BUCKET,
        original: false,
        pending: false,
      })),
    );

  if (fileUpload.mimeType.startsWith("video/")) {
    return pipe(
      selector,
      Option.filter(() => hasCurrentLadder),
      Option.flatMap(ladderRung),
      Either.fromOption(() => new NotFoundError({ message: "Asset not found" })),
    );
  }

  const ladder = (requested: VariantSelector) =>
    Match.value(fileUpload).pipe(
      Match.when({ transformStatus: "Completed", transformRevision: LADDER_REVISION }, () =>
        Option.getOrElse(ladderRung(requested), () => original(false)),
      ),
      Match.when({ transformStatus: "Skipped" }, () => original(false)),
      Match.orElse(() => original(true)),
    );

  const renderedPage = (requested: VariantSelector, page: number) => {
    const plan = planPageVariants();
    const { width, format } = pipe(
      selectVariant({ plan, width: requested.width, format: requested.format }),
      Option.orElse(() => Array.findLast(plan, (variant) => variant.width <= requested.width)),
      Option.getOrElse(() => Array.headNonEmpty(plan)),
    );

    return {
      key: attachmentPageVariantKey({ orgId, fileUploadId: fileUpload.id, page, width, format }),
      bucket: VARIANT_BUCKET,
      original: false,
      pending: false,
    };
  };

  return pipe(
    selector,
    Option.filter(
      () => isTransformableMimeType(fileUpload.mimeType) || isTransformableFile(fileUpload),
    ),
    Option.match({
      onNone: () => original(false),
      onSome: (requested) =>
        Match.value(requested.page ?? 0).pipe(
          Match.when(0, () => ladder(requested)),
          Match.when(
            (page) => page >= fileUpload.renderedPageCount,
            () => original(true),
          ),
          Match.orElse((page) => renderedPage(requested, page)),
        ),
    }),
    Either.right,
  );
};

interface ResolveStampedLadderOptions {
  readonly imageKey: string;
  readonly transformedAt: Date | null;
  readonly selector: Option.Option<VariantSelector>;
  readonly plan: Option.Option<readonly PlannedVariant[]>;
}

const resolveStampedLadder = ({
  imageKey,
  transformedAt,
  selector,
  plan,
}: ResolveStampedLadderOptions) => {
  const original = (pending: boolean) => ({
    key: imageKey,
    bucket: VARIANT_BUCKET,
    original: true,
    pending,
  });

  return Option.match(selector, {
    onNone: () => original(false),
    onSome: (requested) =>
      Option.match(Option.fromNullable(transformedAt), {
        onNone: () => original(true),
        onSome: () =>
          pipe(
            plan,
            Option.flatMap((variants) =>
              selectVariant({ plan: variants, width: requested.width, format: requested.format }),
            ),
            Option.map(({ width, format }) => ({
              key: entityVariantKey({ originalKey: imageKey, width, format }),
              bucket: VARIANT_BUCKET,
              original: false,
              pending: false,
            })),
            Option.getOrElse(() => original(false)),
          ),
      }),
  });
};

interface ResolveBannerVariantOptions {
  readonly imageKey: string;
  readonly imageTransformedAt: Date | null;
  readonly selector: Option.Option<VariantSelector>;
}

export const resolveBannerVariant = ({
  imageKey,
  imageTransformedAt,
  selector,
}: ResolveBannerVariantOptions) =>
  resolveStampedLadder({
    imageKey,
    transformedAt: imageTransformedAt,
    selector,
    plan: Option.some(planVariants({ context: "banner" })),
  });

interface ResolveLinkImageVariantOptions {
  readonly imageKey: string;
  readonly imageWidth: number | null;
  readonly imageTransformedAt: Date | null;
  readonly selector: Option.Option<VariantSelector>;
}

export const resolveLinkImageVariant = ({
  imageKey,
  imageWidth,
  imageTransformedAt,
  selector,
}: ResolveLinkImageVariantOptions) =>
  resolveStampedLadder({
    imageKey,
    transformedAt: imageTransformedAt,
    selector,
    plan: Option.map(Option.fromNullable(imageWidth), (width) =>
      planVariants({ context: "link", source: { width, animated: false } }),
    ),
  });

interface ResolveFaviconVariantOptions {
  readonly iconKey: string;
  readonly width: number | null;
  readonly transformedAt: Date | null;
  readonly selector: Option.Option<VariantSelector>;
}

export const resolveFaviconVariant = ({
  iconKey,
  width,
  transformedAt,
  selector,
}: ResolveFaviconVariantOptions) =>
  resolveStampedLadder({
    imageKey: iconKey,
    transformedAt,
    selector: Option.map(selector, (requested) => ({ ...requested, format: FAVICON_FORMAT })),
    plan: Option.map(Option.fromNullable(width), (sourceWidth) =>
      planVariants({ context: "favicon", source: { width: sourceWidth, animated: false } }),
    ),
  });
