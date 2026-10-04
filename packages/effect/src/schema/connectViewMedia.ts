import { Schema } from "effect";

export const ConnectViewImageVariantSchema = Schema.Struct({
  width: Schema.Int,
  format: Schema.Literal("avif", "webp", "jpeg"),
  url: Schema.String,
});

export const ConnectViewWebPreviewSchema = Schema.Struct({
  webPageId: Schema.String.annotations({ description: "The crawled page, one per URL" }),
  title: Schema.String.annotations({ description: "The crawled page title" }),
  description: Schema.NullOr(Schema.String),
  siteName: Schema.NullOr(Schema.String),
  image: Schema.NullOr(
    Schema.Struct({
      width: Schema.Int,
      height: Schema.Int,
      url: Schema.String.annotations({
        description:
          "Keyed backend-relative path of the stored preview image; ?w=<width>&f=<avif|webp> selects a rung",
      }),
      variants: Schema.Array(ConnectViewImageVariantSchema),
    }),
  ),
});

export type ConnectViewWebPreview = Schema.Schema.Type<typeof ConnectViewWebPreviewSchema>;

export const ConnectViewScreenStudioMediaSchema = Schema.Struct({
  videoUrl: Schema.String.annotations({
    description: "Keyed backend-relative path that redirects to the signed video",
  }),
  posterUrl: Schema.String.annotations({
    description: "Keyed backend-relative path that redirects to the signed poster, or 404s",
  }),
});

export type ConnectViewScreenStudioMedia = Schema.Schema.Type<
  typeof ConnectViewScreenStudioMediaSchema
>;
