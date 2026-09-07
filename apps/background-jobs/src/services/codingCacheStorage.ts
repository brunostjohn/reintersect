import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Config, Effect, Option, Redacted, Schema } from "effect";
import { CODING_CACHE_URL_TTL_SECONDS } from "./codingCacheTypes";
import { sandboxStorageAuthMode } from "./sandboxStorageAuth";

export class CodingCacheStorageError extends Schema.TaggedError<CodingCacheStorageError>()(
  "CodingCacheStorageError",
  { operation: Schema.String, notFound: Schema.Boolean },
) {}

const failure = (operation: string) => (error: unknown) =>
  new CodingCacheStorageError({
    operation,
    notFound: error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404,
  });

interface UploadPartOptions {
  readonly key: string;
  readonly uploadId: string;
  readonly partNumber: number;
}

interface CompleteUploadOptions {
  readonly key: string;
  readonly uploadId: string;
  readonly parts: ReadonlyArray<{ readonly PartNumber: number; readonly ETag: string }>;
}

export class CodingCacheStorage extends Effect.Service<CodingCacheStorage>()(
  "@reintersect/background-jobs/CodingCacheStorage",
  {
    scoped: Effect.gen(function* () {
      const config = yield* Config.all({
        endpoint: Config.string("CODING_CACHE_R2_ENDPOINT").pipe(Config.withDefault("")),
        bucket: Config.string("CODING_CACHE_R2_BUCKET_NAME").pipe(Config.withDefault("")),
        accessKeyId: Config.string("CODING_CACHE_R2_ACCESS_KEY_ID").pipe(Config.withDefault("")),
        secretAccessKey: Config.redacted("CODING_CACHE_R2_SECRET_ACCESS_KEY").pipe(
          Config.withDefault(Redacted.make("")),
        ),
        appEnv: Config.string("APP_ENV").pipe(Config.withDefault("development")),
        appStage: Config.string("APP_STAGE").pipe(Config.withDefault("unknown")),
      });
      const mode = yield* Effect.try({
        try: () => sandboxStorageAuthMode(config.appStage, config.appEnv),
        catch: failure("configuration"),
      });
      const enabled =
        mode !== "disabled" &&
        config.endpoint.trim() !== "" &&
        config.bucket.trim() !== "" &&
        config.accessKeyId.trim() !== "" &&
        Redacted.value(config.secretAccessKey).trim() !== "";
      const client = yield* Effect.acquireRelease(
        Effect.sync(
          () =>
            new S3Client({
              endpoint: enabled ? config.endpoint.trim() : undefined,
              region: "auto",
              forcePathStyle: true,
              maxAttempts: 1,
              requestHandler: {
                connectionTimeout: 10_000,
                requestTimeout: 30_000,
                throwOnRequestTimeout: true,
              },
              credentials: {
                accessKeyId: config.accessKeyId.trim(),
                secretAccessKey: Redacted.value(config.secretAccessKey).trim(),
              },
              requestChecksumCalculation: "WHEN_REQUIRED",
              responseChecksumValidation: "WHEN_REQUIRED",
            }),
        ),
        (acquired) => Effect.sync(() => acquired.destroy()),
      );
      const Bucket = config.bucket.trim();
      const head = Effect.fn("codingCacheStorage.head")((key: string) =>
        Effect.tryPromise({
          try: (abortSignal) =>
            client.send(new HeadObjectCommand({ Bucket, Key: key }), { abortSignal }),
          catch: failure("head"),
        }).pipe(
          Effect.map((result) => Option.some({ bytes: result.ContentLength, etag: result.ETag })),
          Effect.catchIf(
            (error) => error.notFound,
            () => Effect.succeed(Option.none()),
          ),
        ),
      );
      const downloadUrl = Effect.fn("codingCacheStorage.downloadUrl")((key: string) =>
        Effect.tryPromise({
          try: () =>
            getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key }), {
              expiresIn: CODING_CACHE_URL_TTL_SECONDS,
            }),
          catch: failure("sign download"),
        }),
      );
      const uploadUrl = Effect.fn("codingCacheStorage.uploadUrl")((key: string) =>
        Effect.tryPromise({
          try: () =>
            getSignedUrl(client, new PutObjectCommand({ Bucket, Key: key }), {
              expiresIn: CODING_CACHE_URL_TTL_SECONDS,
            }),
          catch: failure("sign upload"),
        }),
      );
      const begin = Effect.fn("codingCacheStorage.begin")((key: string) =>
        Effect.tryPromise({
          try: (abortSignal) =>
            client.send(new CreateMultipartUploadCommand({ Bucket, Key: key }), { abortSignal }),
          catch: failure("begin upload"),
        }).pipe(
          Effect.flatMap((result) => Option.fromNullable(result.UploadId)),
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(
              new CodingCacheStorageError({ operation: "begin upload", notFound: false }),
            ),
          ),
          Effect.timeoutFail({
            duration: "30 seconds",
            onTimeout: () =>
              new CodingCacheStorageError({ operation: "begin upload", notFound: false }),
          }),
          Effect.interruptible,
        ),
      );
      const partUrl = Effect.fn("codingCacheStorage.partUrl")((options: UploadPartOptions) =>
        Effect.tryPromise({
          try: () =>
            getSignedUrl(
              client,
              new UploadPartCommand({
                Bucket,
                Key: options.key,
                UploadId: options.uploadId,
                PartNumber: options.partNumber,
              }),
              { expiresIn: CODING_CACHE_URL_TTL_SECONDS },
            ),
          catch: failure("sign part"),
        }),
      );
      const complete = Effect.fn("codingCacheStorage.complete")((options: CompleteUploadOptions) =>
        Effect.tryPromise({
          try: (abortSignal) =>
            client.send(
              new CompleteMultipartUploadCommand({
                Bucket,
                Key: options.key,
                UploadId: options.uploadId,
                MultipartUpload: { Parts: [...options.parts] },
              }),
              { abortSignal },
            ),
          catch: failure("complete upload"),
        }).pipe(Effect.asVoid),
      );
      const abort = Effect.fn("codingCacheStorage.abort")((key: string, uploadId: string) =>
        Effect.tryPromise({
          try: (abortSignal) =>
            client.send(new AbortMultipartUploadCommand({ Bucket, Key: key, UploadId: uploadId }), {
              abortSignal,
            }),
          catch: failure("abort upload"),
        }).pipe(Effect.asVoid),
      );

      return { enabled, head, downloadUrl, uploadUrl, begin, partUrl, complete, abort };
    }),
  },
) {}
