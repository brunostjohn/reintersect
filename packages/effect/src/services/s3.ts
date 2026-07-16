import type { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Config, Effect, Option, Redacted } from "effect";
import {
  BufferConvertCause,
  CommandCreateCause,
  GenericS3ErrorCause,
  GetFileCause,
  S3DeleteCause,
  S3Error,
  S3UploadCause,
  SignedUrlCause,
} from "@/errors/s3";

/**
 * Build an RFC 6266 `Content-Disposition` value for an attachment download,
 * safe against filenames containing quotes, control chars, or non-ASCII.
 *
 * - The quoted `filename=` form is sanitized to printable ASCII with `\` and `"`
 *   escaped per RFC 7230. Non-ASCII bytes are stripped — they belong in the
 *   extended form below.
 * - The `filename*=UTF-8''…` form (RFC 5987) carries the original filename
 *   percent-encoded so modern clients render it correctly. It must be listed
 *   *after* `filename=` so legacy clients that don't understand `filename*` fall
 *   back gracefully.
 */
const buildContentDisposition = (fileName: string): string => {
  // Strip control chars (incl. CR/LF — header-injection vector) and replace
  // any unsafe quoted-string chars in the ASCII fallback.
  const ascii = fileName
    // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control bytes is the point
    .replace(/[\x00-\x1f\x7f]+/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[^\x20-\x7e]+/g, "_");
  // encodeURIComponent leaves a few RFC 5987-disallowed chars (' ( ) *)
  // unescaped, so finish the job by hand.
  const extended = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${extended}`;
};

export interface UploadFileOptions {
  key: string;
  file: string | Uint8Array | Buffer | Readable | ArrayBuffer;
  bucket?: "apollo" | "aphrodite";
}

export interface GetFileOptions<K> {
  key?: K | null;
  cdn?: string;
  expireIn?: number;
  fileName?: string;
  cacheControl?: string;
}

export class S3Service extends Effect.Service<S3Service>()("@reintersect/backend/s3/S3Service", {
  effect: Effect.gen(function* () {
    const accessKeyId = yield* Config.string("R2_ACCESS_KEY_ID");
    const secretAccessKey = yield* Config.redacted("R2_SECRET_ACCESS_KEY");
    const endpoint = yield* Config.string("R2_ENDPOINT");

    const aphroditeBucket = yield* Config.string("APHRODITE_BUCKET_NAME");
    const apolloBucket = yield* Config.string("APOLLO_BUCKET_NAME");

    const s3Client = new S3Client({
      region: "auto",
      credentials: {
        accessKeyId: accessKeyId,
        secretAccessKey: Redacted.value(secretAccessKey),
      },
      endpoint: endpoint,
    });

    const uploadFile = Effect.fn("s3.uploadFile")(function* ({
      key,
      file,
      bucket = "apollo",
    }: UploadFileOptions) {
      const fileBuffer = yield* Effect.sync(() =>
        file instanceof ArrayBuffer ? Buffer.from(file) : file,
      ).pipe(
        Effect.mapError(
          (e) => new S3Error({ cause: new BufferConvertCause({ originalError: Option.some(e) }) }),
        ),
      );

      const command = yield* Effect.sync(
        () =>
          new PutObjectCommand({
            Bucket: bucket === "aphrodite" ? aphroditeBucket : apolloBucket,
            Key: key,
            Body: fileBuffer,
          }),
      ).pipe(
        Effect.mapError(
          (e) => new S3Error({ cause: new CommandCreateCause({ originalError: Option.some(e) }) }),
        ),
      );

      const response = yield* Effect.tryPromise({
        try: async () => await s3Client.send(command),
        catch: (e) =>
          new S3Error({ cause: new S3UploadCause({ originalError: Option.fromNullable(e) }) }),
      });

      return response;
    });

    const getFile = Effect.fn("s3.getFile")(function* ({
      key,
      cdn = "apollo",
      expireIn = 60 * 60 * 24 * 6,
      fileName,
      cacheControl,
    }: GetFileOptions<string>) {
      if (!key)
        return yield* Effect.fail(
          new S3Error({ cause: new GetFileCause({ message: "Key is required" }) }),
        );

      const appStage = yield* Config.string("APP_STAGE").pipe(
        Effect.mapError(
          () =>
            new S3Error({
              cause: new GenericS3ErrorCause({
                originalError: Option.none(),
                message: "Failed to get app stage",
                method: "S3Service.getFile",
              }),
            }),
        ),
      );
      const cdnUrl =
        appStage === "production"
          ? `https://${cdn}.cdn.reintersect.com/`
          : `https://${appStage}.${cdn}.cdn-internal.corp.reintersect.com/`;
      const url = `${cdnUrl}${key}`;
      if (key.startsWith(cdnUrl)) return yield* Effect.succeed(key);
      if (cdn === "apollo") return yield* Effect.succeed(url);

      const responseContentDisposition = fileName ? buildContentDisposition(fileName) : undefined;

      const signedUrl = yield* Effect.tryPromise({
        try: async () =>
          await getSignedUrl(
            s3Client,
            new GetObjectCommand({
              Bucket: aphroditeBucket,
              Key: key,
              ResponseCacheControl: cacheControl,
              ResponseContentDisposition: responseContentDisposition,
            }),
            { expiresIn: expireIn },
          ),
        catch: (e) =>
          new S3Error({ cause: new SignedUrlCause({ originalError: Option.fromNullable(e) }) }),
      });

      return yield* Effect.succeed(signedUrl);
    });

    /**
     * Like `getFile`, but succeeds with `undefined` when `key` is missing
     * instead of failing. Use for optional keys, e.g. a user's profile image
     * that may not be set.
     */
    const getFileIfKey = Effect.fn("s3.getFileIfKey")(function* (options: GetFileOptions<string>) {
      if (!options.key) return undefined;
      return yield* getFile(options);
    });

    const deleteFile = Effect.fn("s3.deleteFile")(function* (
      key: string,
      bucket: "apollo" | "aphrodite" = "aphrodite",
    ) {
      const bucketName = bucket === "aphrodite" ? aphroditeBucket : apolloBucket;
      yield* Effect.tryPromise({
        try: () => s3Client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key })),
        catch: (e) =>
          new S3Error({ cause: new S3DeleteCause({ originalError: Option.fromNullable(e) }) }),
      });
    });

    return {
      uploadFile,
      getFile,
      getFileIfKey,
      deleteFile,
    };
  }),
}) {}
