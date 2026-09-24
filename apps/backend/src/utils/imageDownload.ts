import type { FileUpload } from "@reintersect/database";
import {
  ATTACHMENT_MAX_WIDTH,
  attachmentVariantKey,
  isRasterImageMimeType,
  LADDER_REVISION,
  planVariants,
  selectVariant,
} from "@reintersect/effect/imageVariants";
import { Option, pipe, Schema } from "effect";

export const DownloadVariantSchema = Schema.Literal("jpeg");

export type DownloadVariant = typeof DownloadVariantSchema.Type;

export const DownloadQuerySchema = Schema.Struct({
  variant: Schema.optional(DownloadVariantSchema),
});

const JPEG_MIME_TYPE = "image/jpeg";

const EXTENSION_PATTERN = /(?<=.)\.[^.]*$/u;

export const jpegFileName = (fileName: string) => `${fileName.replace(EXTENSION_PATTERN, "")}.jpg`;

interface JpegDownloadRungOptions {
  readonly file: Pick<
    FileUpload,
    | "id"
    | "fileName"
    | "mimeType"
    | "width"
    | "imageAnimated"
    | "transformStatus"
    | "transformRevision"
  >;
  readonly orgId: string;
  readonly variant: DownloadVariant | undefined;
}

export const jpegDownloadRung = ({ file, orgId, variant }: JpegDownloadRungOptions) =>
  pipe(
    Option.fromNullable(variant),
    Option.filter(
      () =>
        isRasterImageMimeType(file.mimeType) &&
        file.transformStatus === "Completed" &&
        file.transformRevision === LADDER_REVISION,
    ),
    Option.flatMap(() => Option.fromNullable(file.width)),
    Option.flatMap((width) =>
      selectVariant({
        plan: planVariants({
          context: "attachment",
          source: { width, animated: file.imageAnimated === true },
        }),
        width: ATTACHMENT_MAX_WIDTH,
        format: "jpeg",
      }),
    ),
    Option.filter((rung) => rung.format === "jpeg"),
    Option.map((rung) => ({
      key: attachmentVariantKey({
        orgId,
        fileUploadId: file.id,
        width: rung.width,
        format: rung.format,
      }),
      fileName: jpegFileName(file.fileName),
      mimeType: JPEG_MIME_TYPE,
    })),
  );
