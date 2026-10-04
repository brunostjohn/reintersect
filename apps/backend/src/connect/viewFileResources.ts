import type { ConnectViewResources } from "@reintersect/effect/schema";
import type { ViewContext } from "./viewContext";
import type { ViewFileRow, VisibleViewFile } from "./viewFiles";
import { attachmentWidths, hasRenderedPages } from "@reintersect/effect/imageVariants";
import { Mux } from "@reintersect/effect/services";
import { filePreviewKind } from "@reintersect/effect/types";
import {
  viewAssetDownloadPath,
  viewAssetPath,
  viewAssetVariantPath,
} from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Match, Option, pipe, Record, String } from "effect";
import { viewPath } from "./viewPaths";

type ViewFileResource = ConnectViewResources["files"][string];

type ViewVideoResource = ConnectViewResources["videos"][string];

type ViewImageVariant = NonNullable<ViewFileResource["variants"]>[number];

const THUMBNAIL_WIDTHS = [320, 768, 1536] as const;

const fileKind = (mimeType: string) =>
  Match.value(mimeType).pipe(
    Match.when(String.startsWith("image/"), () => "image" as const),
    Match.when(String.startsWith("video/"), () => "video" as const),
    Match.orElse(() => "file" as const),
  );

const basePath = (context: ViewContext, file: ViewFileRow) =>
  viewAssetPath({
    connectionId: context.connectionId,
    linkNonce: context.linkNonce,
    fileId: file.id,
  });

interface VariantsAtOptions {
  readonly base: string;
  readonly widths: ReadonlyArray<number>;
  readonly formats: ReadonlyArray<ViewImageVariant["format"]>;
}

const variantsAt = ({ base, widths, formats }: VariantsAtOptions) =>
  Array.flatMap(widths, (width) =>
    Array.map(
      formats,
      (format): ViewImageVariant => ({
        width,
        format,
        url: viewAssetVariantPath({ base, width, format }),
      }),
    ),
  );

const thumbnailFields = (base: string) => ({
  thumbnailUrl: viewAssetVariantPath({ base, width: THUMBNAIL_WIDTHS[0], format: "webp" }),
  variants: variantsAt({ base, widths: THUMBNAIL_WIDTHS, formats: ["webp"] }),
});

interface ToViewFileResourceOptions {
  readonly context: ViewContext;
  readonly file: ViewFileRow;
  readonly preview: Option.Option<string>;
}

const toViewFileResource = ({ context, file, preview }: ToViewFileResourceOptions) => {
  const base = basePath(context, file);
  const shared = {
    name: file.fileName,
    mimeType: file.mimeType,
    size: file.fileSize,
    width: file.width ?? undefined,
    height: file.height ?? undefined,
  };

  return Match.value(fileKind(file.mimeType)).pipe(
    Match.when(
      "image",
      (kind): ViewFileResource => ({
        ...shared,
        kind,
        url: base,
        variants: variantsAt({
          base,
          widths: attachmentWidths(file.width ?? undefined),
          formats: file.imageAnimated === true ? ["webp"] : ["avif", "webp"],
        }),
      }),
    ),
    Match.when(
      "video",
      (kind): ViewFileResource => ({
        ...shared,
        ...thumbnailFields(base),
        kind,
        url: viewAssetDownloadPath(base),
      }),
    ),
    Match.when(
      "file",
      (kind): ViewFileResource => ({
        ...shared,
        ...(hasRenderedPages(filePreviewKind(file)) ? thumbnailFields(base) : {}),
        kind,
        url: base,
        preview: Option.getOrUndefined(preview),
      }),
    ),
    Match.exhaustive,
  );
};

export interface ViewFileResourcesOptions {
  readonly context: ViewContext;
  readonly files: ReadonlyArray<ViewFileRow>;
  readonly previews: HashMap.HashMap<string, string>;
}

export const viewFileResources = ({ context, files, previews }: ViewFileResourcesOptions) =>
  Record.fromEntries(
    Array.map(
      files,
      (file) =>
        [
          file.id,
          toViewFileResource({ context, file, preview: HashMap.get(previews, file.id) }),
        ] as const,
    ),
  );

const signedPlayback = Effect.fn("connect.view.signedPlayback")(function* (
  asset: NonNullable<ViewFileRow["videoAsset"]>,
) {
  const mux = yield* Mux;

  return yield* pipe(
    Option.fromNullable(asset.playbackId),
    Option.filter(() => asset.status === "Ready"),
    Option.match({
      onNone: () => Effect.succeedNone,
      onSome: (playbackId) =>
        mux.signPlayback({ playbackId }).pipe(
          Effect.map(Option.some),
          Effect.catchTag("MuxError", (error) =>
            Effect.logWarning("Could not sign a shared video", {
              operation: error.operation,
              reason: error.reason,
            }).pipe(Effect.as(Option.none())),
          ),
        ),
    }),
  );
});

const posterUrl = (context: ViewContext, file: ViewFileRow) =>
  pipe(
    Array.last(attachmentWidths(file.width ?? undefined)),
    Option.filter(() => file.transformStatus === "Completed"),
    Option.map((width) =>
      viewAssetVariantPath({ base: basePath(context, file), width, format: "webp" }),
    ),
    Option.getOrNull,
  );

export interface LoadViewVideoResourcesOptions {
  readonly context: ViewContext;
  readonly videos: ReadonlyArray<VisibleViewFile>;
}

export const loadViewVideoResources = Effect.fn("connect.view.videoResources")(function* ({
  context,
  videos,
}: LoadViewVideoResourcesOptions) {
  const entries = yield* Effect.forEach(
    videos,
    ({ file, location }) =>
      Effect.transposeMapOption(Option.fromNullable(file.videoAsset), (asset) =>
        Effect.map(
          signedPlayback(asset),
          (signed) =>
            [
              file.id,
              {
                status: asset.status,
                playbackId: asset.playbackId,
                tokens: Option.getOrNull(
                  Option.map(signed, ({ playback, thumbnail, storyboard }) => ({
                    playback,
                    thumbnail,
                    storyboard,
                  })),
                ),
                expiresAt: Option.getOrNull(Option.map(signed, ({ expiresAtMs }) => expiresAtMs)),
                posterUrl: posterUrl(context, file),
                aspectRatio: asset.aspectRatio ?? undefined,
                durationMs: asset.durationMs ?? undefined,
                viewerPath: viewPath({ context, target: location }),
              } satisfies ViewVideoResource,
            ] as const,
        ),
      ),
    { concurrency: 8 },
  );

  return Record.fromEntries(Array.getSomes(entries));
});
