import type { WebPageRow } from "@reintersect/effect/services";
import type { StoredWebImage } from "./types";
import { createHash } from "node:crypto";
import { isRasterImageMimeType, webPageImageKey } from "@reintersect/effect/imageVariants";
import { linkHostname } from "@reintersect/effect/links";
import { ImageTransform, LinkFetcher, S3Service } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

export const WEB_PAGE_IMAGE_MAX_BYTES = 3 * 1024 * 1024;

export const WEB_PAGE_IMAGE_MIN_WIDTH = 200;

export const WEB_PAGE_IMAGE_MIN_HEIGHT = 100;

const IMAGE_BUCKET = "aphrodite";

const NO_IMAGE: StoredWebImage = { image: null, transform: null };

export const mediaTypeOf = (contentType: string) =>
  (contentType.split(";")[0] ?? "").trim().toLowerCase();

export const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export class WebPageImageRejectedError extends Error {}

const acceptedImage = Effect.fn("jobs.crawlWebPage.image.accept")(function* (imageUrl: string) {
  const fetcher = yield* LinkFetcher;
  const imageTransform = yield* ImageTransform;

  const fetched = yield* fetcher.fetchImage(imageUrl, { maxBytes: WEB_PAGE_IMAGE_MAX_BYTES });
  const mediaType = mediaTypeOf(fetched.contentType);
  const probe = yield* imageTransform.probe(fetched.bytes);
  const accepted =
    isRasterImageMimeType(mediaType) &&
    probe.width >= WEB_PAGE_IMAGE_MIN_WIDTH &&
    probe.height >= WEB_PAGE_IMAGE_MIN_HEIGHT;

  yield* Effect.annotateCurrentSpan({ accepted, mediaType });

  return accepted
    ? Option.some({ bytes: fetched.bytes, mediaType, width: probe.width, height: probe.height })
    : Option.none();
});

export const storeWebPageImage = Effect.fn("jobs.crawlWebPage.image")(function* (
  page: WebPageRow,
  imageUrl: string | null,
) {
  const s3 = yield* S3Service;

  if (imageUrl === null) return NO_IMAGE;

  yield* Effect.annotateCurrentSpan({ host: linkHostname(imageUrl) });

  const accepted = yield* acceptedImage(imageUrl).pipe(
    Effect.tapError((error) => Effect.logInfo("Dropped a web page image", { reason: error._tag })),
    Effect.option,
    Effect.map(Option.flatten),
  );

  if (Option.isNone(accepted)) return NO_IMAGE;

  const { bytes, height, mediaType, width } = accepted.value;
  const key = webPageImageKey({ webPageId: page.id, contentHash: sha256Hex(bytes) });
  const changed = key !== page.imageKey;

  yield* Effect.annotateCurrentSpan({ changed });

  if (changed) {
    yield* s3.uploadFile({
      bucket: IMAGE_BUCKET,
      key,
      file: bytes,
      contentType: mediaType,
      contentLength: bytes.byteLength,
    });
  }

  const previous = changed
    ? {
        previousImageKey: page.imageKey ?? undefined,
        previousImageWidth: page.imageWidth ?? undefined,
      }
    : {};
  const needsTransform = changed || page.imageTransformedAt === null;

  return {
    image: { sourceUrl: imageUrl, key, width, height },
    transform: needsTransform ? { _tag: "link", webPageId: page.id, ...previous } : null,
  } satisfies StoredWebImage;
});
