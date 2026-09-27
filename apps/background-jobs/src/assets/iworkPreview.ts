import { Effect, Option, Schema } from "effect";
import { unzipSync } from "fflate";
import { IWORK_PREVIEW_MAX_BYTES } from "#assets/limits";

const PREVIEW_ENTRY = "QuickLook/Preview.pdf";

export class IworkPreviewError extends Schema.TaggedError<IworkPreviewError>()(
  "IworkPreviewError",
  { message: Schema.String },
) {}

export const iworkPreviewPdf = (bytes: Uint8Array) =>
  Effect.try({
    try: () =>
      unzipSync(bytes, {
        filter: (file) =>
          file.name === PREVIEW_ENTRY && file.originalSize <= IWORK_PREVIEW_MAX_BYTES,
      }),
    catch: () => new IworkPreviewError({ message: "Could not open the iWork package" }),
  }).pipe(
    Effect.map((entries) =>
      Option.filter(
        Option.fromNullable(entries[PREVIEW_ENTRY]),
        (pdf) => pdf.byteLength <= IWORK_PREVIEW_MAX_BYTES,
      ),
    ),
    Effect.tap((preview) =>
      Effect.annotateCurrentSpan({ "asset.iwork.preview": Option.isSome(preview) }),
    ),
    Effect.withSpan("assets.iworkPreviewPdf"),
  );
