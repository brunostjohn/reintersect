import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Effect, Schema, Option, Redacted, Config } from "effect";
import type { Readable } from "stream";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface UploadFileOptions {
  key: string;
  file: string | Uint8Array | Buffer | Readable | ArrayBuffer;
  bucket?: "apollo" | "aphrodite";
}

export interface GetFileOptions<K> {
  key?: K | null;
  cdn?: string;
  expireIn?: number;
}

export class BufferConvertError extends Schema.TaggedError<BufferConvertError>(
  "BufferConvertError"
)("BufferConvertError", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class CommandCreateError extends Schema.TaggedError<CommandCreateError>(
  "CommandCreateError"
)("CommandCreateError", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class S3Error extends Schema.TaggedError<S3Error>("S3Error")("S3Error", {
  originalError: Schema.Option(Schema.Any),
}) {}

export class Base64DecodeError extends Schema.TaggedError<Base64DecodeError>("Base64DecodeError")(
  "Base64DecodeError",
  {
    originalError: Schema.Option(Schema.Any),
  }
) {}

export class SignedUrlError extends Schema.TaggedError<SignedUrlError>("SignedUrlError")(
  "SignedUrlError",
  {
    originalError: Schema.Option(Schema.Any),
  }
) {}

export class GetFileError extends Schema.TaggedError<GetFileError>("GetFileError")("GetFileError", {
  message: Schema.String,
}) {}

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
        file instanceof ArrayBuffer ? Buffer.from(file) : file
      ).pipe(Effect.mapError((e) => new BufferConvertError({ originalError: e })));

      const command = yield* Effect.sync(
        () =>
          new PutObjectCommand({
            Bucket: bucket === "aphrodite" ? aphroditeBucket : apolloBucket,
            Key: key,
            Body: fileBuffer,
          })
      ).pipe(Effect.mapError((e) => new CommandCreateError({ originalError: e })));

      const response = yield* Effect.tryPromise({
        try: async () => await s3Client.send(command),
        catch: (e) => new S3Error({ originalError: Option.fromNullable(e) }),
      });

      return response;
    });

    const getFile = Effect.fn("s3.getFile")(function* ({
      key,
      cdn = "apollo",
      expireIn = 60 * 64 * 24 * 30,
    }: GetFileOptions<string>) {
      if (!key) return yield* Effect.fail(new GetFileError({ message: "Key is required" }));

      const appStage = yield* Config.string("APP_STAGE");
      const cdnUrl =
        appStage === "production"
          ? `https://${cdn}.cdn.reintersect.com/`
          : `https://${appStage}.${cdn}.cdn-internal.corp.reintersect.com/`;
      const url = `${cdnUrl}${key}`;
      if (key.startsWith(cdnUrl)) return yield* Effect.succeed(key);
      if (cdn === "apollo") return yield* Effect.succeed(url);

      const signedUrl = yield* Effect.tryPromise({
        try: async () =>
          await getSignedUrl(
            s3Client,
            new GetObjectCommand({ Bucket: aphroditeBucket, Key: key }),
            { expiresIn: expireIn }
          ),
        catch: (e) => new SignedUrlError({ originalError: Option.fromNullable(e) }),
      });

      return yield* Effect.succeed(signedUrl);
    });

    return {
      uploadFile,
      getFile,
    };
  }),
}) {}
