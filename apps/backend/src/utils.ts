import type { PersistedFile } from "@effect/platform/Multipart";
import type { TenantTokenGeneratorOptions } from "meilisearch";
import { createHmac } from "node:crypto";
import { type Headers as EffectHeaders, FileSystem, HttpServerRequest } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { type PrismaConnectionError, PrismaService } from "@reintersect/database";
import {
  BadRequestError,
  GenericError,
  MeilisearchError,
  MeilisearchGenericCause,
} from "@reintersect/effect/errors";
import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { dev } from "@reintersect/effect/utils";
import { Config, Effect, Option, Redacted } from "effect";
import { generateTenantToken } from "meilisearch/token";
import slugify from "slugify";
import { HashError } from "#errors/index";
import { createRedis, redis } from "./db";

export { dev };

export const createPubSub = async (channel: string, onError?: (err: Error) => void) => {
  const pub = redis;
  const sub = createRedis();

  await sub.subscribe(channel, (err) => {
    if (err) {
      onError?.(err);
    }
  });

  return { pub, sub };
};

export const genOrgSlug = (
  name: string,
  id?: string,
  attempts = 0,
): Effect.Effect<string, PrismaConnectionError, PrismaService> =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const slugMaybe = slugify(name, {
      lower: true,
      remove: /[^a-zA-Z0-9\d:]/g,
      strict: true,
      trim: true,
    });

    const slugAttempts = `${slugMaybe}-${attempts}`;

    const slug = yield* db.organization.findFirst({
      where: {
        slug: attempts > 0 ? slugAttempts : slugMaybe,
      },
      select: {
        slug: true,
        id: true,
      },
    });

    if (slug) {
      return yield* genOrgSlug(name, id, attempts + 1);
    }

    return attempts > 0 ? slugAttempts : slugMaybe;
  });

export const requireRasterImageType = (contentType: string) =>
  Effect.liftPredicate(
    contentType.toLowerCase(),
    isRasterImageMimeType,
    () =>
      new BadRequestError({ message: "Only JPEG, PNG, WebP, GIF and AVIF images are supported" }),
  );

export const uploadUserImage = Effect.fn("utils.uploadUserImage")(function* (
  { path, contentType }: Pick<PersistedFile, "contentType" | "path">,
  userId: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const { uploadFile } = yield* S3Service;

  const imageType = yield* requireRasterImageType(contentType);
  const file = yield* fs
    .readFile(path)
    .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));
  const key = `userProfiles/${userId}/${createId()}.${imageType.split("/")[1]}`;

  yield* uploadFile({
    key,
    file,
    contentType: imageType,
  });

  return key;
});

interface UploadOrgImageBytesOptions {
  readonly bytes: Uint8Array;
  readonly contentType: string;
  readonly orgId: string;
}

export const uploadOrgImageBytes = Effect.fn("utils.uploadOrgImageBytes")(function* ({
  bytes,
  contentType,
  orgId,
}: UploadOrgImageBytesOptions) {
  const { uploadFile } = yield* S3Service;

  const imageType = yield* requireRasterImageType(contentType);
  const key = `orgProfiles/${orgId}/${createId()}.${imageType.split("/")[1]}`;

  yield* uploadFile({
    key,
    file: bytes,
    contentType: imageType,
  });

  return key;
});

export const uploadOrgImage = Effect.fn("utils.uploadOrgImage")(function* (
  { path, contentType }: PersistedFile,
  orgId: string,
) {
  const fs = yield* FileSystem.FileSystem;

  const file = yield* fs
    .readFile(path)
    .pipe(Effect.mapError(() => new GenericError({ message: "Failed to read file" })));

  return yield* uploadOrgImageBytes({ bytes: file, contentType, orgId });
});

export const createIntercomHash = Effect.fn("utils.createIntercomHash")(function* (userId: string) {
  const key = yield* Config.redacted("INTERCOM_HMAC_KEY").pipe(
    Effect.mapError(() => new HashError({ message: "Failed to get Intercom hash key" })),
  );

  const hash = yield* Effect.try({
    try: () => createHmac("sha256", Redacted.value(key)).update(userId).digest("hex"),
    catch: () => new HashError({ message: "Failed to create Intercom hash" }),
  });

  return hash;
});

export const createFeaturebaseHash = Effect.fn("utils.createFeaturebaseHash")(function* (
  userId: string,
) {
  const key = yield* Config.redacted("FEATUREBASE_USER_HASH_KEY").pipe(
    Effect.mapError(() => new HashError({ message: "Failed to get Featurebase hash key" })),
  );

  const hash = yield* Effect.try({
    try: () => createHmac("sha256", Redacted.value(key)).update(userId).digest("hex"),
    catch: () => new HashError({ message: "Failed to create Featurebase hash" }),
  });

  return hash;
});

export const generateMeilisearchToken = Effect.fn("utils.generateMeilisearchToken")(function* (
  options: TenantTokenGeneratorOptions,
) {
  return yield* Effect.tryPromise({
    try: async () => await generateTenantToken(options),
    catch: (error) =>
      new MeilisearchError({
        cause: new MeilisearchGenericCause({
          originalError: Option.some(error),
          message: "Failed to generate meilisearch token",
        }),
      }),
  });
});

const effectHeadersToNormalHeaders = (headers: EffectHeaders.Headers | Headers) => {
  if (headers instanceof Headers) {
    return headers;
  }

  const record = headers as Record<string, string>;
  const normalHeaders = new Headers(record);
  return normalHeaders;
};

export const extractHeaders = Effect.fn("utils.extractHeaders")(function* (
  headersMaybe?: EffectHeaders.Headers,
) {
  const req = yield* Effect.serviceOption(HttpServerRequest.HttpServerRequest).pipe(
    Effect.andThen((r) =>
      r.pipe(
        Option.map(({ headers }) => ({ headers })),
        Option.getOrElse(() => ({
          headers: headersMaybe ? effectHeadersToNormalHeaders(headersMaybe) : null,
        })),
      ),
    ),
  );

  const { headers } = req;

  if (!headers) {
    return yield* new GenericError({ message: "Failed to get headers" });
  }

  return effectHeadersToNormalHeaders(headers);
});
