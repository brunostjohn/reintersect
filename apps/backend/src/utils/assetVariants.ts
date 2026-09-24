import type { FileUpload } from "@reintersect/database";
import { NotFoundError } from "@reintersect/effect/errors";
import {
  attachmentVariantKey,
  entityVariantKey,
  IMAGE_VARIANT_FORMATS,
  isRasterImageMimeType,
  LADDER_REVISION,
  planVariants,
  selectVariant,
} from "@reintersect/effect/imageVariants";
import { Effect, Match, Option, pipe, Schema } from "effect";

const VARIANT_BUCKET = "aphrodite";

export const VariantSelectorSchema = Schema.Struct({
  width: Schema.propertySignature(
    Schema.NumberFromString.pipe(Schema.int(), Schema.positive()),
  ).pipe(Schema.fromKey("w")),
  format: Schema.propertySignature(Schema.Literal(...IMAGE_VARIANT_FORMATS)).pipe(
    Schema.fromKey("f"),
  ),
});

export type VariantSelector = typeof VariantSelectorSchema.Type;

export const requestedVariantSelector = Effect.fn("asset.requestedVariantSelector")(function* (
  query: string | undefined,
) {
  const params = new URLSearchParams(query);
  const requested = { w: params.get("w"), f: params.get("f") };

  if (requested.w === null && requested.f === null) return Option.none<VariantSelector>();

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
    | "mimeType"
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

  const completed = (requested: VariantSelector) => (sourceWidth: number) =>
    pipe(
      selectVariant({
        plan: planVariants({
          context: "attachment",
          source: { width: sourceWidth, animated: fileUpload.imageAnimated === true },
        }),
        width: requested.width,
        format: requested.format,
      }),
      Option.map(({ width, format }) => ({
        key: attachmentVariantKey({ orgId, fileUploadId: fileUpload.id, width, format }),
        bucket: VARIANT_BUCKET,
        original: false,
        pending: false,
      })),
      Option.getOrElse(() => original(false)),
    );

  return pipe(
    selector,
    Option.filter(() => isRasterImageMimeType(fileUpload.mimeType)),
    Option.match({
      onNone: () => original(false),
      onSome: (requested) =>
        Match.value(fileUpload).pipe(
          Match.when({ transformStatus: "Completed", transformRevision: LADDER_REVISION }, () =>
            Option.match(Option.fromNullable(fileUpload.width), {
              onNone: () => original(false),
              onSome: completed(requested),
            }),
          ),
          Match.when({ transformStatus: "Skipped" }, () => original(false)),
          Match.orElse(() => original(true)),
        ),
    }),
  );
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
}: ResolveBannerVariantOptions) => {
  const original = (pending: boolean) => ({
    key: imageKey,
    bucket: VARIANT_BUCKET,
    original: true,
    pending,
  });

  return Option.match(selector, {
    onNone: () => original(false),
    onSome: (requested) =>
      Option.match(Option.fromNullable(imageTransformedAt), {
        onNone: () => original(true),
        onSome: () =>
          pipe(
            selectVariant({
              plan: planVariants({ context: "banner" }),
              width: requested.width,
              format: requested.format,
            }),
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
