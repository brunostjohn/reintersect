import { RateLimiter } from "@effect/experimental";
import { createId } from "@paralleldrive/cuid2";
import { NotFoundError, RateLimitError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Option, Schema } from "effect";
import { prepareSharedFileDownload } from "@/utils/fileDownload";

// The Redis TTL is the download-link lifetime; presigned URLs are minted fresh
// per request with DOWNLOAD_URL_EXPIRY, so the two can never drift apart.
export const DOWNLOAD_LINK_EXPIRY = Duration.days(6);
export const DOWNLOAD_URL_EXPIRY = Duration.minutes(5);

const RESOLVE_ATTEMPT_RATE_LIMIT = 300;

export const downloadLinkKey = (shareId: string) => `reintersect::{downloadLink}::${shareId}`;

const DownloadLinkEntry = Schema.Struct({
  fileId: Schema.String,
});

type DownloadLinkEntry = typeof DownloadLinkEntry.Type;

export const createDownloadShareId = () => createId();

export const storeDownloadLink = Effect.fn("files.storeDownloadLink")(function* (
  shareId: string,
  entry: DownloadLinkEntry,
) {
  const redis = yield* RedisClientService;

  yield* redis.set(downloadLinkKey(shareId), entry, { expire: DOWNLOAD_LINK_EXPIRY });
});

export const loadDownloadLink = Effect.fn("files.loadDownloadLink")(function* (shareId: string) {
  const redis = yield* RedisClientService;
  const value = yield* redis.get(downloadLinkKey(shareId));

  if (value === null) return Option.none<DownloadLinkEntry>();

  return yield* Effect.try({
    try: () => JSON.parse(value),
    catch: () => undefined,
  }).pipe(Effect.flatMap(Schema.decodeUnknown(DownloadLinkEntry)), Effect.option);
});

interface ResolveDownloadLinkOptions {
  shareId: string;
  userId: string;
}

export const resolveDownloadLink = Effect.fn("files.resolveDownloadLink")(function* ({
  shareId,
  userId,
}: ResolveDownloadLinkOptions) {
  const ratelimiter = yield* RateLimiter.RateLimiter;

  yield* ratelimiter
    .consume({
      key: `files::dl-resolve::${userId}`,
      limit: RESOLVE_ATTEMPT_RATE_LIMIT,
      window: Duration.hours(1),
      tokens: 1,
      onExceeded: "fail",
      algorithm: "token-bucket",
    })
    .pipe(Effect.mapError((error) => new RateLimitError({ message: error.message })));

  return yield* Effect.gen(function* () {
    const entry = yield* loadDownloadLink(shareId).pipe(Effect.flatten);
    return yield* prepareSharedFileDownload({ fileId: entry.fileId, userId });
  }).pipe(
    Effect.catchTags({
      NoSuchElementException: () =>
        Effect.fail(new NotFoundError({ message: "Download link is invalid or expired" })),
      NotFoundError: () =>
        Effect.fail(new NotFoundError({ message: "Download link is invalid or expired" })),
      NotAllowedError: () =>
        Effect.fail(new NotFoundError({ message: "Download link is invalid or expired" })),
      UnpaidError: () =>
        Effect.fail(new NotFoundError({ message: "Download link is invalid or expired" })),
    }),
  );
});
