import type { FileUpload } from "@reintersect/database";
import { HttpApp, HttpServerResponse } from "@effect/platform";
import { NotFoundError } from "@reintersect/effect/errors";
import { hasRenderedPages } from "@reintersect/effect/imageVariants";
import { inlineResponseContentType, S3Service } from "@reintersect/effect/services";
import { type FilePreviewKindOptions, filePreviewKind } from "@reintersect/effect/types";
import { Duration, Effect, Match } from "effect";
import { ASSET_CACHE_CONTROL, ASSET_SIGNED_URL_EXPIRY } from "#utils/assetPresign";

export const imageRouteSource = (file: FilePreviewKindOptions) =>
  Match.value(file).pipe(
    Match.when(
      ({ mimeType }) => mimeType.startsWith("image/"),
      () => "image" as const,
    ),
    Match.when(
      ({ mimeType }) => mimeType.startsWith("video/"),
      () => "video" as const,
    ),
    Match.when(
      (value) => hasRenderedPages(filePreviewKind(value)),
      () => "rendered" as const,
    ),
    Match.orElse(() => "unsupported" as const),
  );

export const missingRenderedImage = HttpApp.appendPreResponseHandler((_request, response) =>
  Effect.succeed(HttpServerResponse.setHeader(response, "Cache-Control", "no-store")),
).pipe(Effect.zipRight(Effect.fail(new NotFoundError({ message: "Asset not found" }))));

export const presignUploadInline = Effect.fn("asset.presignUploadInline")(function* (
  file: Pick<FileUpload, "bucket" | "fileName" | "mimeType" | "objectUrl">,
) {
  const { agentAttachmentsBucket, getAgentAttachment, getFile } = yield* S3Service;

  const responseContentType = inlineResponseContentType(file.mimeType);
  const expiresIn = Duration.toSeconds(ASSET_SIGNED_URL_EXPIRY);

  yield* Effect.annotateCurrentSpan("asset.bucket", file.bucket);

  return yield* Match.value(file.bucket).pipe(
    Match.whenOr("apollo", "aphrodite", (cdn) =>
      getFile({
        key: file.objectUrl,
        cdn,
        fileName: file.fileName,
        disposition: "inline",
        responseContentType,
        expireIn: expiresIn,
        cacheControl: ASSET_CACHE_CONTROL,
      }),
    ),
    Match.when("seed-fixtures", () =>
      Effect.fail(new NotFoundError({ message: "Asset not found" })),
    ),
    Match.when(agentAttachmentsBucket, () =>
      getAgentAttachment(file.objectUrl, {
        fileName: file.fileName,
        disposition: "inline",
        responseContentType,
        expiresIn,
      }),
    ),
    Match.orElse(() => Effect.dieMessage("Unknown upload bucket")),
  );
});
