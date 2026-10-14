import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { Config, Effect, Option, Redacted, Schema } from "effect";

export class StructuringExportStorageError extends Schema.TaggedError<StructuringExportStorageError>()(
  "StructuringExportStorageError",
  { operation: Schema.Literal("head", "put"), notFound: Schema.Boolean },
) {}

const failure = (operation: "head" | "put") => (error: unknown) =>
  new StructuringExportStorageError({
    operation,
    notFound: error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404,
  });

export interface ExportObject {
  readonly key: string;
  readonly body: Uint8Array;
  readonly contentType: string;
}

export class StructuringExportStorage extends Effect.Service<StructuringExportStorage>()(
  "@reintersect/background-jobs/StructuringExportStorage",
  {
    scoped: Effect.gen(function* () {
      const config = yield* Config.all({
        endpoint: Config.string("STRUCTURING_EXPORT_R2_ENDPOINT").pipe(Config.withDefault("")),
        bucket: Config.string("STRUCTURING_EXPORT_R2_BUCKET_NAME").pipe(Config.withDefault("")),
        accessKeyId: Config.string("STRUCTURING_EXPORT_R2_ACCESS_KEY_ID").pipe(
          Config.withDefault(""),
        ),
        secretAccessKey: Config.redacted("STRUCTURING_EXPORT_R2_SECRET_ACCESS_KEY").pipe(
          Config.withDefault(Redacted.make("")),
        ),
      });
      const enabled =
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
                requestTimeout: 60_000,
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
      const head = Effect.fn("structuringExportStorage.head")((key: string) =>
        Effect.tryPromise({
          try: (abortSignal) =>
            client.send(new HeadObjectCommand({ Bucket, Key: key }), { abortSignal }),
          catch: failure("head"),
        }).pipe(
          Effect.map((result) => Option.some({ bytes: result.ContentLength ?? 0 })),
          Effect.catchIf(
            (error) => error.notFound,
            () => Effect.succeed(Option.none()),
          ),
        ),
      );
      const put = Effect.fn("structuringExportStorage.put")(
        ({ key, body, contentType }: ExportObject) =>
          Effect.tryPromise({
            try: (abortSignal) =>
              client.send(
                new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }),
                { abortSignal },
              ),
            catch: failure("put"),
          }).pipe(Effect.asVoid),
      );

      return { enabled, head, put };
    }),
  },
) {}
