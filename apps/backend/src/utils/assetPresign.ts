import { HttpServerResponse } from "@effect/platform";
import { NotFoundError } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { Duration, Effect, Match } from "effect";

export const ASSET_SIGNED_URL_EXPIRY = Duration.days(7);
const ASSET_CACHE_MAX_AGE = Duration.subtract(ASSET_SIGNED_URL_EXPIRY, Duration.hours(1));
export const ASSET_CACHE_CONTROL = `private, max-age=${Duration.toSeconds(ASSET_CACHE_MAX_AGE)}`;
const PENDING_ASSET_CACHE_CONTROL = "private, no-store";

const wantsPresignedUrlJson = (query: string | undefined) =>
  new URLSearchParams(query).get("redirect") === "false";

interface AssetResponseOptions {
  readonly url: string;
  readonly pending: boolean;
  readonly query: string | undefined;
}

// Consumed by the dashboard service worker's asset image cache: a
// credentialed cors fetch may not follow the cross-origin 302 to R2, so the
// worker asks for the presigned URL as JSON and fetches the object itself.
export const assetResponse = ({ url, pending, query }: AssetResponseOptions) => {
  if (wantsPresignedUrlJson(query)) {
    return HttpServerResponse.unsafeJson(
      { url, pending },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  return HttpServerResponse.redirect(url, {
    status: 302,
    headers: { "Cache-Control": pending ? PENDING_ASSET_CACHE_CONTROL : ASSET_CACHE_CONTROL },
  });
};

interface PresignAssetObjectOptions {
  readonly key: string;
  readonly bucket: string;
  readonly fileName?: string;
}

export const presignAssetObject = Effect.fn("asset.presignAssetObject")(function* ({
  key,
  bucket,
  fileName,
}: PresignAssetObjectOptions) {
  const { agentAttachmentsBucket, getAgentAttachment, getFile } = yield* S3Service;

  yield* Effect.annotateCurrentSpan("asset.bucket", bucket);

  return yield* Match.value(bucket).pipe(
    Match.whenOr("apollo", "aphrodite", (cdn) =>
      getFile({
        key,
        cdn,
        fileName,
        expireIn: Duration.toSeconds(ASSET_SIGNED_URL_EXPIRY),
        cacheControl: ASSET_CACHE_CONTROL,
      }),
    ),
    Match.when(agentAttachmentsBucket, () =>
      getAgentAttachment(key, {
        fileName,
        expiresIn: Duration.toSeconds(ASSET_SIGNED_URL_EXPIRY),
      }),
    ),
    Match.orElse(() => Effect.fail(new NotFoundError({ message: "Asset not found" }))),
  );
});
