import { Schema } from "effect";

export class ImageProbeCause extends Schema.TaggedError<ImageProbeCause>()("ImageProbeCause", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class ImageEncodeCause extends Schema.TaggedError<ImageEncodeCause>()("ImageEncodeCause", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class UnsupportedImageCause extends Schema.TaggedError<UnsupportedImageCause>()(
  "UnsupportedImageCause",
  {
    message: Schema.String,
  },
) {}

export class ImageRuntimeUnavailableCause extends Schema.TaggedError<ImageRuntimeUnavailableCause>()(
  "ImageRuntimeUnavailableCause",
  {
    module: Schema.Literal("sharp"),
  },
) {}

export const ImageTransformErrorCause = Schema.Union(
  ImageProbeCause,
  ImageEncodeCause,
  UnsupportedImageCause,
  ImageRuntimeUnavailableCause,
);

export type ImageTransformErrorCause = Schema.Schema.Type<typeof ImageTransformErrorCause>;

export class ImageTransformError extends Schema.TaggedError<ImageTransformError>()(
  "ImageTransformError",
  {
    cause: ImageTransformErrorCause,
  },
) {}
