import type { LinkIconCandidate } from "@reintersect/effect/services";
import type { CrawlFailure } from "./types";
import { PrismaService } from "@reintersect/database";
import { isRasterImageMimeType, webFaviconKey } from "@reintersect/effect/imageVariants";
import {
  linkHostname,
  WEB_FAVICON_STALE_AFTER,
  WEB_PAGE_MAX_ATTEMPTS,
  WEB_PAGE_RETRY_FAILED_AFTER,
} from "@reintersect/effect/links";
import { ImageTransform, LinkFetcher, S3Service } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Either, Option, Order, pipe } from "effect";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { mediaTypeOf, sha256Hex } from "./image";
import { crawlFailureOf } from "./metadata";
import { WebPageUnsupportedError } from "./types";

export const WEB_FAVICON_MAX_BYTES = 256 * 1024;

export const WEB_FAVICON_MAX_SIZE = 256;

export const WEB_FAVICON_RASTER_SIZE = 128;

const ICON_BUCKET = "aphrodite";

const ICO_HEADER_BYTES = 6;

const ICO_ENTRY_BYTES = 16;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ICO_MEDIA_TYPES: ReadonlyArray<string> = ["image/x-icon", "image/vnd.microsoft.icon"];

const SVG_MEDIA_TYPE = "image/svg+xml";

const SVG_SNIFF_BYTES = 512;

const SVG_OPENING = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?(?:<!DOCTYPE[^>]*>\s*)?<svg[\s>]/iu;

const UNSUPPORTED_ICON_MESSAGE = "The icon is not an image the crawler stores";

const iconWidthsOf = (sizes: string | undefined) =>
  Array.map(Array.fromIterable((sizes ?? "").matchAll(/(\d+)x\d+/giu)), ([, width]) =>
    Number(width),
  );

const iconSizeOf = (sizes: string | undefined) =>
  pipe(
    iconWidthsOf(sizes),
    Array.filter((width) => width <= WEB_FAVICON_MAX_SIZE),
    Array.reduce(0, (largest, width) => Math.max(largest, width)),
  );

const fitsSizeCap = ({ sizes }: LinkIconCandidate) =>
  Array.match(iconWidthsOf(sizes), {
    onEmpty: () => true,
    onNonEmpty: Array.some((width) => width <= WEB_FAVICON_MAX_SIZE),
  });

const hasPathExtension = (href: string, extension: string) =>
  Option.liftThrowable((url: string) => new URL(url))(href).pipe(
    Option.exists(({ pathname }) => pathname.toLowerCase().endsWith(extension)),
  );

const isPngIcon = ({ href, rel, type }: LinkIconCandidate) =>
  rel !== "apple-touch-icon" &&
  (type?.toLowerCase() === "image/png" || hasPathExtension(href, ".png"));

const isSvgIcon = ({ href, rel, type }: LinkIconCandidate) =>
  rel !== "apple-touch-icon" &&
  (type?.toLowerCase() === SVG_MEDIA_TYPE || hasPathExtension(href, ".svg"));

const BY_SIZE_DESCENDING = Order.reverse(
  Order.mapInput(Order.number, ({ sizes }: LinkIconCandidate) => iconSizeOf(sizes)),
);

export const faviconCandidateUrls = (
  candidates: ReadonlyArray<LinkIconCandidate>,
  pageUrl: string,
) => {
  const sized = Array.filter(candidates, fitsSizeCap);
  const appleTouch = Array.filter(sized, ({ rel }) => rel === "apple-touch-icon");
  const pngIcons = Array.sort(Array.filter(sized, isPngIcon), BY_SIZE_DESCENDING);
  const svgIcons = Array.filter(candidates, isSvgIcon);
  const fallback = Option.liftThrowable((url: string) => new URL("/favicon.ico", url).toString())(
    pageUrl,
  );

  return pipe(
    [...appleTouch, ...pngIcons, ...svgIcons],
    Array.map(({ href }) => href),
    Array.appendAll(Option.toArray(fallback)),
    Array.dedupe,
  );
};

const startsWithPngSignature = (bytes: Uint8Array) =>
  bytes.byteLength >= PNG_SIGNATURE.length &&
  PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);

export const isIco = (bytes: Uint8Array) =>
  bytes.byteLength >= ICO_HEADER_BYTES &&
  bytes[0] === 0 &&
  bytes[1] === 0 &&
  bytes[2] === 1 &&
  bytes[3] === 0;

export const pngFromIco = (bytes: Uint8Array) => {
  if (!isIco(bytes)) return Option.none<Uint8Array>();

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4, true);

  return pipe(
    Array.range(0, count),
    Array.take(count),
    Array.filter((index) => ICO_HEADER_BYTES + (index + 1) * ICO_ENTRY_BYTES <= bytes.byteLength),
    Array.filterMap((index) => {
      const entry = ICO_HEADER_BYTES + index * ICO_ENTRY_BYTES;
      const size = view.getUint32(entry + 8, true);
      const offset = view.getUint32(entry + 12, true);
      const image = bytes.subarray(offset, offset + size);

      return offset + size <= bytes.byteLength && startsWithPngSignature(image)
        ? Option.some({ width: view.getUint8(entry) || 256, image })
        : Option.none();
    }),
    Array.sort(
      Order.reverse(Order.mapInput(Order.number, ({ width }: { width: number }) => width)),
    ),
    Array.head,
    Option.map(({ image }) => image),
  );
};

const unsupportedIcon = () => new WebPageUnsupportedError({ message: UNSUPPORTED_ICON_MESSAGE });

export const isSvg = (bytes: Uint8Array, mediaType: string) =>
  mediaType === SVG_MEDIA_TYPE ||
  SVG_OPENING.test(new TextDecoder().decode(bytes.subarray(0, SVG_SNIFF_BYTES)));

const rasterIconOf = Effect.fn("jobs.crawlWebPage.favicon.raster")(function* (
  bytes: Uint8Array,
  mediaType: string,
) {
  const imageTransform = yield* ImageTransform;

  if (isIco(bytes))
    return yield* Option.match(pngFromIco(bytes), {
      onNone: () => Effect.fail(unsupportedIcon()),
      onSome: (png) => Effect.succeed({ bytes: png, mediaType: "image/png" }),
    });

  if (isSvg(bytes, mediaType)) {
    const raster = yield* imageTransform
      .rasterizeVector({ source: bytes, size: WEB_FAVICON_RASTER_SIZE })
      .pipe(Effect.catchTag("ImageTransformError", () => Effect.fail(unsupportedIcon())));

    return { bytes: raster.data, mediaType: raster.contentType };
  }

  return !ICO_MEDIA_TYPES.includes(mediaType) && isRasterImageMimeType(mediaType)
    ? { bytes, mediaType }
    : yield* unsupportedIcon();
});

const fetchIcon = Effect.fn("jobs.crawlWebPage.favicon.fetch")(function* (url: string) {
  const fetcher = yield* LinkFetcher;
  const imageTransform = yield* ImageTransform;

  const fetched = yield* fetcher.fetchImage(url, { maxBytes: WEB_FAVICON_MAX_BYTES });
  const icon = yield* rasterIconOf(fetched.bytes, mediaTypeOf(fetched.contentType));
  const probe = yield* imageTransform
    .probe(icon.bytes)
    .pipe(Effect.catchTag("ImageTransformError", () => Effect.fail(unsupportedIcon())));

  return { ...icon, sourceUrl: url, width: probe.width, height: probe.height };
});

interface StoredFavicon {
  readonly fetchedAt: Date | null;
  readonly failure: string | null;
  readonly attempts: number;
}

const fetchedWithin = (fetchedAt: Date | null, now: Date, within: Duration.Duration) =>
  fetchedAt !== null && now.getTime() - fetchedAt.getTime() <= Duration.toMillis(within);

export const isFaviconFresh = (stored: StoredFavicon, now: Date) =>
  stored.failure !== null && stored.attempts < WEB_PAGE_MAX_ATTEMPTS
    ? fetchedWithin(stored.fetchedAt, now, WEB_PAGE_RETRY_FAILED_AFTER)
    : fetchedWithin(stored.fetchedAt, now, WEB_FAVICON_STALE_AFTER);

export const resolveFavicon = Effect.fn("jobs.crawlWebPage.favicon")(function* (
  pageUrl: string,
  candidates: ReadonlyArray<LinkIconCandidate>,
) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;
  const scheduler = yield* ImageTransformScheduler;

  const host = linkHostname(pageUrl);
  const now = new Date(yield* Clock.currentTimeMillis);

  yield* Effect.annotateCurrentSpan({ host });

  if (host === "") return Option.none<string>();

  const stored = yield* db.webFavicon.upsert({ where: { host }, create: { host }, update: {} });

  if (isFaviconFresh(stored, now)) {
    yield* Effect.annotateCurrentSpan({ outcome: "fresh" });

    return Option.some(stored.id);
  }

  const urls = faviconCandidateUrls(candidates, pageUrl);
  const fetched = yield* Array.match(urls, {
    onEmpty: () => Effect.fail(unsupportedIcon()),
    onNonEmpty: (all) => Effect.firstSuccessOf(Array.map(all, fetchIcon)),
  }).pipe(Effect.either);

  yield* Either.match(fetched, {
    onLeft: (error) => {
      const { failure }: CrawlFailure = crawlFailureOf(error);

      return Effect.annotateCurrentSpan({ outcome: failure }).pipe(
        Effect.zipRight(
          db.webFavicon.update({
            where: { id: stored.id },
            data: { failure, fetchedAt: now, attempts: { increment: 1 } },
          }),
        ),
      );
    },
    onRight: (icon) =>
      Effect.gen(function* () {
        const key = webFaviconKey({ faviconId: stored.id, contentHash: sha256Hex(icon.bytes) });
        const changed = key !== stored.iconKey;

        yield* Effect.annotateCurrentSpan({ outcome: "stored", changed });

        if (changed) {
          yield* s3.uploadFile({
            bucket: ICON_BUCKET,
            key,
            file: icon.bytes,
            contentType: icon.mediaType,
            contentLength: icon.bytes.byteLength,
          });
        }

        yield* db.webFavicon.update({
          where: { id: stored.id },
          data: {
            sourceUrl: icon.sourceUrl,
            iconKey: key,
            width: icon.width,
            height: icon.height,
            fetchedAt: now,
            attempts: 0,
            failure: null,
            ...(changed ? { transformedAt: null } : {}),
          },
        });

        if (changed) {
          yield* scheduler.scheduleTransform(
            {
              _tag: "favicon",
              faviconId: stored.id,
              ...(stored.iconKey === null ? {} : { previousImageKey: stored.iconKey }),
            },
            key,
          );
        }
      }),
  });

  return Option.some(stored.id);
});
