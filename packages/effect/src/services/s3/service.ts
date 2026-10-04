import type {
  AgentAttachmentObjectMetadata,
  ContentDispositionType,
  CopyAgentAttachmentOptions,
  CopyFileOptions,
  CreateAgentAttachmentUploadOptions,
  CreatePutObjectCommandOptions,
  CreateSlackExportUploadOptions,
  DeleteFilesOptions,
  GetFileOptions,
  ListKeysOptions,
  ReadFileOptions,
  S3ObjectHead,
  S3ObjectOptions,
  UploadAgentAttachmentOptions,
  UploadFileOptions,
} from "./types";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Array, Chunk, Config, Effect, Match, Option, Redacted, Stream } from "effect";
import {
  BufferConvertCause,
  CommandCreateCause,
  GenericS3ErrorCause,
  GetFileCause,
  MissingObjectCause,
  S3DeleteCause,
  S3Error,
  S3ListCause,
  S3UploadCause,
  SignedUrlCause,
} from "#errors/s3";

const DELETE_OBJECTS_BATCH_SIZE = 1000;

const agentAttachmentsBucketForStage = (appStage: string) => {
  if (appStage === "production") return "reintersect-agent-uploads-production";
  if (appStage === "staging") return "reintersect-agent-uploads-staging";
  return "reintersect-agent-uploads-dev";
};

export const AGENT_ATTACHMENT_URL_EXPIRY_SECONDS = 60 * 5;

export interface GetAgentAttachmentOptions {
  readonly disposition?: ContentDispositionType;
  readonly expiresIn?: number;
  readonly fileName?: string;
  readonly responseContentType?: string;
}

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
const buildContentDisposition = (fileName: string, type: ContentDispositionType): string => {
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
  return `${type}; filename="${ascii}"; filename*=UTF-8''${extended}`;
};

export const createPutObjectCommand = Effect.fn("s3.createPutObjectCommand")(function* ({
  bucket,
  cacheControl,
  contentLength,
  contentType,
  file,
  key,
}: CreatePutObjectCommandOptions) {
  const body = yield* Effect.try({
    try: () => (file instanceof ArrayBuffer ? Buffer.from(file) : file),
    catch: (error) =>
      new S3Error({
        cause: new BufferConvertCause({ originalError: Option.some(error) }),
      }),
  });

  return yield* Effect.try({
    try: () =>
      new PutObjectCommand({
        Body: body,
        Bucket: bucket,
        CacheControl: cacheControl,
        ContentLength: contentLength,
        ContentType: contentType,
        Key: key,
      }),
    catch: (error) =>
      new S3Error({
        cause: new CommandCreateCause({ originalError: Option.some(error) }),
      }),
  });
});

const directDownloadUrl = (resolvedKey: string, cdnUrl: string, cdn: string) => {
  if (resolvedKey.startsWith(cdnUrl)) return Option.some(resolvedKey);
  if (cdn === "apollo") return Option.some(`${cdnUrl}${resolvedKey}`);
  return Option.none<string>();
};

const isMissingObject = (error: unknown) =>
  error instanceof S3ServiceException &&
  (error.name === "NoSuchKey" || error.$metadata.httpStatusCode === 404);

interface ReadObjectOptions {
  readonly bucket: string;
  readonly client: S3Client;
  readonly key: string;
  readonly method: string;
}

const readObject = Effect.fn("s3.readObject")(function* ({
  bucket,
  client,
  key,
  method,
}: ReadObjectOptions) {
  const response = yield* Effect.tryPromise({
    try: () => client.send(new GetObjectCommand({ Bucket: bucket, Key: key })),
    catch: (error) =>
      new S3Error({
        cause: isMissingObject(error)
          ? new MissingObjectCause({ message: "The object does not exist" })
          : new GenericS3ErrorCause({
              originalError: Option.some(error),
              message: "Failed to read an object",
              method,
            }),
      }),
  });
  const body = yield* Option.fromNullable(response.Body).pipe(
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new S3Error({ cause: new GetFileCause({ message: "Object body is missing" }) })),
    ),
  );

  return yield* Effect.tryPromise({
    try: () => body.transformToByteArray(),
    catch: (error) =>
      new S3Error({
        cause: new GenericS3ErrorCause({
          originalError: Option.some(error),
          message: "Failed to buffer an object",
          method,
        }),
      }),
  });
});

export class S3Service extends Effect.Service<S3Service>()("@reintersect/backend/s3/S3Service", {
  scoped: Effect.gen(function* () {
    const accessKeyId = yield* Config.string("R2_ACCESS_KEY_ID");
    const secretAccessKey = yield* Config.redacted("R2_SECRET_ACCESS_KEY");
    const endpoint = yield* Config.string("R2_ENDPOINT");
    const aphroditeBucket = yield* Config.string("APHRODITE_BUCKET_NAME");
    const apolloBucket = yield* Config.string("APOLLO_BUCKET_NAME");

    const appStage = yield* Config.string("APP_STAGE").pipe(
      Effect.mapError(
        () =>
          new S3Error({
            cause: new GenericS3ErrorCause({
              originalError: Option.none(),
              message: "Failed to load the application stage",
              method: "S3Service",
            }),
          }),
      ),
    );
    const agentAttachmentsAccessKeyId = yield* Config.string("AGENT_ATTACHMENTS_R2_ACCESS_KEY_ID");
    const agentAttachmentsSecretAccessKey = yield* Config.redacted(
      "AGENT_ATTACHMENTS_R2_SECRET_ACCESS_KEY",
    );
    const agentAttachmentsEndpoint = yield* Config.string("AGENT_ATTACHMENTS_R2_ENDPOINT");
    const agentAttachmentsBucket = yield* Config.string("AGENT_ATTACHMENTS_R2_BUCKET_NAME").pipe(
      Config.withDefault(agentAttachmentsBucketForStage(appStage)),
    );

    const s3Client = yield* Effect.try({
      try: () =>
        new S3Client({
          region: "auto",
          credentials: {
            accessKeyId,
            secretAccessKey: Redacted.value(secretAccessKey),
          },
          endpoint,
        }),
      catch: (error) =>
        new S3Error({
          cause: new GenericS3ErrorCause({
            originalError: Option.some(error),
            message: "Failed to create the S3 client",
            method: "S3Service",
          }),
        }),
    });

    const agentAttachmentsClient = yield* Effect.try({
      try: () =>
        new S3Client({
          region: "auto",
          credentials: {
            accessKeyId: agentAttachmentsAccessKeyId,
            secretAccessKey: Redacted.value(agentAttachmentsSecretAccessKey),
          },
          endpoint: agentAttachmentsEndpoint,
        }),
      catch: (error) =>
        new S3Error({
          cause: new GenericS3ErrorCause({
            originalError: Option.some(error),
            message: "Failed to create the agent attachment S3 client",
            method: "S3Service",
          }),
        }),
    });

    yield* Effect.addFinalizer(() =>
      Effect.try({
        try: () => s3Client.destroy(),
        catch: (error) =>
          new S3Error({
            cause: new GenericS3ErrorCause({
              originalError: Option.some(error),
              message: "Failed to destroy the S3 client",
              method: "S3Service",
            }),
          }),
      }).pipe(Effect.ignore),
    );
    yield* Effect.addFinalizer(() =>
      Effect.try({
        try: () => agentAttachmentsClient.destroy(),
        catch: (error) =>
          new S3Error({
            cause: new GenericS3ErrorCause({
              originalError: Option.some(error),
              message: "Failed to destroy the agent attachment S3 client",
              method: "S3Service",
            }),
          }),
      }).pipe(Effect.ignore),
    );

    const uploadFile = Effect.fn("s3.uploadFile")(function* ({
      key,
      file,
      bucket = "apollo",
      cacheControl,
      contentLength,
      contentType,
    }: UploadFileOptions) {
      const bucketName = bucket === "aphrodite" ? aphroditeBucket : apolloBucket;
      const command = yield* createPutObjectCommand({
        bucket: bucketName,
        cacheControl,
        contentLength,
        contentType,
        file,
        key,
      });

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
      disposition = "attachment",
      responseContentType,
    }: GetFileOptions<string>) {
      const resolvedKey = yield* Option.fromNullable(key).pipe(
        Effect.filterOrFail(
          (candidate) => candidate.length > 0,
          () => new S3Error({ cause: new GetFileCause({ message: "Key is required" }) }),
        ),
        Effect.catchTag("NoSuchElementException", () =>
          Effect.fail(new S3Error({ cause: new GetFileCause({ message: "Key is required" }) })),
        ),
      );
      const cdnUrl =
        appStage === "production"
          ? `https://${cdn}.cdn.reintersect.com/`
          : `https://${appStage}.${cdn}.cdn-internal.corp.reintersect.com/`;
      return yield* Option.match(directDownloadUrl(resolvedKey, cdnUrl, cdn), {
        onNone: () =>
          Effect.try({
            try: () =>
              new GetObjectCommand({
                Bucket: aphroditeBucket,
                Key: resolvedKey,
                ResponseCacheControl: cacheControl,
                ResponseContentDisposition: fileName
                  ? buildContentDisposition(fileName, disposition)
                  : undefined,
                ResponseContentType: responseContentType,
              }),
            catch: (error) =>
              new S3Error({
                cause: new CommandCreateCause({ originalError: Option.some(error) }),
              }),
          }).pipe(
            Effect.flatMap((command) =>
              Effect.tryPromise({
                try: async () => await getSignedUrl(s3Client, command, { expiresIn: expireIn }),
                catch: (error) =>
                  new S3Error({
                    cause: new SignedUrlCause({ originalError: Option.some(error) }),
                  }),
              }),
            ),
          ),
        onSome: Effect.succeed,
      });
    });

    /**
     * Like `getFile`, but succeeds with `undefined` when `key` is missing
     * instead of failing. Use for optional keys, e.g. a user's profile image
     * that may not be set.
     */
    const getFileIfKey = Effect.fn("s3.getFileIfKey")(function* (options: GetFileOptions<string>) {
      return yield* Effect.if(options.key === undefined || options.key === null, {
        onTrue: () => Effect.succeed(undefined),
        onFalse: () => getFile(options),
      });
    });

    const deleteFile = Effect.fn("s3.deleteFile")(function* (
      key: string,
      bucket: "apollo" | "aphrodite" = "aphrodite",
    ) {
      const bucketName = bucket === "aphrodite" ? aphroditeBucket : apolloBucket;
      const command = yield* Effect.try({
        try: () => new DeleteObjectCommand({ Bucket: bucketName, Key: key }),
        catch: (error) =>
          new S3Error({
            cause: new CommandCreateCause({ originalError: Option.some(error) }),
          }),
      });

      yield* Effect.tryPromise({
        try: () => s3Client.send(command),
        catch: (e) =>
          new S3Error({ cause: new S3DeleteCause({ originalError: Option.fromNullable(e) }) }),
      });
    });

    const deleteFiles = Effect.fn("s3.deleteFiles")(function* ({
      keys,
      bucket = "aphrodite",
    }: DeleteFilesOptions) {
      const bucketName = bucket === "aphrodite" ? aphroditeBucket : apolloBucket;

      yield* Effect.annotateCurrentSpan({ "s3.bucket": bucket, "s3.keys": keys.length });
      yield* Effect.forEach(
        Array.chunksOf(keys, DELETE_OBJECTS_BATCH_SIZE),
        (batch) =>
          Effect.tryPromise({
            try: () =>
              s3Client.send(
                new DeleteObjectsCommand({
                  Bucket: bucketName,
                  Delete: { Objects: Array.map(batch, (key) => ({ Key: key })), Quiet: true },
                }),
              ),
            catch: (error) =>
              new S3Error({ cause: new S3DeleteCause({ originalError: Option.some(error) }) }),
          }).pipe(
            Effect.filterOrFail(
              (response) => Array.isEmptyReadonlyArray(response.Errors ?? []),
              (response) =>
                new S3Error({
                  cause: new S3DeleteCause({ originalError: Option.fromNullable(response.Errors) }),
                }),
            ),
          ),
        { discard: true },
      );
    });

    const listKeys = Effect.fn("s3.listKeys")(function* ({ bucket, prefix }: ListKeysOptions) {
      const bucketName = bucket === "aphrodite" ? aphroditeBucket : apolloBucket;

      yield* Effect.annotateCurrentSpan({ "s3.bucket": bucket, "s3.prefix": prefix });

      const keys = yield* Stream.paginateEffect(Option.none<string>(), (continuationToken) =>
        Effect.tryPromise({
          try: () =>
            s3Client.send(
              new ListObjectsV2Command({
                Bucket: bucketName,
                ContinuationToken: Option.getOrUndefined(continuationToken),
                Prefix: prefix,
              }),
            ),
          catch: (error) =>
            new S3Error({ cause: new S3ListCause({ originalError: Option.some(error) }) }),
        }).pipe(
          Effect.map((response) => [
            Array.filterMap(response.Contents ?? [], (object) => Option.fromNullable(object.Key)),
            Option.fromNullable(response.NextContinuationToken).pipe(
              Option.filter(() => response.IsTruncated === true),
              Option.map(Option.some),
            ),
          ]),
        ),
      ).pipe(Stream.flattenIterables, Stream.runCollect);

      return Chunk.toReadonlyArray(keys);
    });

    const readFile = Effect.fn("s3.readFile")(function* ({ key, bucket }: ReadFileOptions) {
      yield* Effect.annotateCurrentSpan({ "s3.bucket": bucket, "s3.key": key });

      return yield* readObject({
        bucket: bucket === "aphrodite" ? aphroditeBucket : apolloBucket,
        client: s3Client,
        key,
        method: "readFile",
      });
    });

    const copyFile = Effect.fn("s3.copyFile")(function* ({
      sourceBucket,
      sourceKey,
      bucket,
      key,
    }: CopyFileOptions) {
      const sourceBucketName = sourceBucket === "aphrodite" ? aphroditeBucket : apolloBucket;

      yield* Effect.annotateCurrentSpan({
        "s3.source_bucket": sourceBucket,
        "s3.bucket": bucket,
        "s3.key": key,
      });
      yield* Effect.tryPromise({
        try: () =>
          s3Client.send(
            new CopyObjectCommand({
              Bucket: bucket === "aphrodite" ? aphroditeBucket : apolloBucket,
              CopySource: `${sourceBucketName}/${encodeURIComponent(sourceKey).replaceAll("%2F", "/")}`,
              Key: key,
            }),
          ),
        catch: (error) =>
          new S3Error({
            cause: isMissingObject(error)
              ? new MissingObjectCause({ message: "The source object does not exist" })
              : new GenericS3ErrorCause({
                  originalError: Option.some(error),
                  message: "Failed to copy an object",
                  method: "copyFile",
                }),
          }),
      });
    });

    const createAgentAttachmentUpload = Effect.fn("s3.createAgentAttachmentUpload")(function* ({
      key,
      contentLength,
      contentType,
    }: CreateAgentAttachmentUploadOptions) {
      const command = new PutObjectCommand({
        Bucket: agentAttachmentsBucket,
        Key: key,
        ContentLength: contentLength,
        ContentType: contentType,
      });

      return yield* Effect.tryPromise({
        try: () => getSignedUrl(agentAttachmentsClient, command, { expiresIn: 15 * 60 }),
        catch: (error) =>
          new S3Error({ cause: new SignedUrlCause({ originalError: Option.some(error) }) }),
      });
    });

    const createSlackExportUpload = Effect.fn("s3.createSlackExportUpload")(function* ({
      key,
      contentLength,
    }: CreateSlackExportUploadOptions) {
      const command = new PutObjectCommand({
        Bucket: agentAttachmentsBucket,
        Key: key,
        ContentLength: contentLength,
        ContentType: "application/zip",
      });

      return yield* Effect.tryPromise({
        try: () => getSignedUrl(agentAttachmentsClient, command, { expiresIn: 60 * 60 }),
        catch: (error) =>
          new S3Error({ cause: new SignedUrlCause({ originalError: Option.some(error) }) }),
      });
    });

    const objectLocation = ({ bucket, key }: S3ObjectOptions) =>
      Match.value(bucket).pipe(
        Match.when("agentAttachments", () => ({
          client: agentAttachmentsClient,
          input: { Bucket: agentAttachmentsBucket, Key: key },
        })),
        Match.when("aphrodite", () => ({
          client: s3Client,
          input: { Bucket: aphroditeBucket, Key: key },
        })),
        Match.when("apollo", () => ({
          client: s3Client,
          input: { Bucket: apolloBucket, Key: key },
        })),
        Match.exhaustive,
      );

    const sendHeadObject = (options: S3ObjectOptions) => {
      const { client, input } = objectLocation(options);

      return Effect.tryPromise({
        try: () => client.send(new HeadObjectCommand(input)),
        catch: (error) =>
          new S3Error({
            cause: isMissingObject(error)
              ? new MissingObjectCause({ message: "The object does not exist" })
              : new GenericS3ErrorCause({
                  originalError: Option.some(error),
                  message: "Failed to inspect an object",
                  method: "headObject",
                }),
          }),
      });
    };

    const headObject = Effect.fn("s3.headObject")(function* (options: S3ObjectOptions) {
      yield* Effect.annotateCurrentSpan({ "s3.bucket": options.bucket, "s3.key": options.key });
      const response = yield* sendHeadObject(options);

      return {
        contentLength: response.ContentLength ?? 0,
        etag: response.ETag?.replaceAll('"', "") ?? "",
      } satisfies S3ObjectHead;
    });

    const streamObject = (options: S3ObjectOptions) =>
      Effect.gen(function* () {
        const { client, input } = objectLocation(options);
        const response = yield* Effect.tryPromise({
          try: () => client.send(new GetObjectCommand(input)),
          catch: (error) =>
            new S3Error({
              cause: isMissingObject(error)
                ? new MissingObjectCause({ message: "The object does not exist" })
                : new GenericS3ErrorCause({
                    originalError: Option.some(error),
                    message: "Failed to open an object stream",
                    method: "streamObject",
                  }),
            }),
        });
        const body = yield* Option.fromNullable(response.Body).pipe(
          Effect.catchTag("NoSuchElementException", () =>
            Effect.fail(
              new S3Error({ cause: new GetFileCause({ message: "Object body is missing" }) }),
            ),
          ),
        );

        return Stream.fromReadableStream({
          evaluate: () => body.transformToWebStream(),
          onError: (error) =>
            new S3Error({
              cause: new GenericS3ErrorCause({
                originalError: Option.some(error),
                message: "Failed to read an object stream",
                method: "streamObject",
              }),
            }),
        });
      }).pipe(
        Effect.withSpan("s3.streamObject", {
          attributes: { "s3.bucket": options.bucket, "s3.key": options.key },
        }),
        Stream.unwrap,
      );

    const uploadAgentAttachment = Effect.fn("s3.uploadAgentAttachment")(function* ({
      key,
      file,
      contentLength,
      contentType,
    }: UploadAgentAttachmentOptions) {
      const command = yield* createPutObjectCommand({
        bucket: agentAttachmentsBucket,
        key,
        file,
        contentLength,
        contentType,
      });
      yield* Effect.tryPromise({
        try: () => agentAttachmentsClient.send(command),
        catch: (error) =>
          new S3Error({ cause: new S3UploadCause({ originalError: Option.some(error) }) }),
      });
    });

    const headAgentAttachment = Effect.fn("s3.headAgentAttachment")(function* (key: string) {
      const response = yield* sendHeadObject({ bucket: "agentAttachments", key });

      return {
        contentLength: response.ContentLength ?? 0,
        contentType: response.ContentType ?? "application/octet-stream",
        etag: response.ETag?.replaceAll('"', "") ?? "",
      } satisfies AgentAttachmentObjectMetadata;
    });

    const copyAgentAttachment = Effect.fn("s3.copyAgentAttachment")(function* ({
      sourceKey,
      destinationKey,
    }: CopyAgentAttachmentOptions) {
      yield* Effect.tryPromise({
        try: () =>
          agentAttachmentsClient.send(
            new CopyObjectCommand({
              Bucket: agentAttachmentsBucket,
              CopySource: `${agentAttachmentsBucket}/${encodeURIComponent(sourceKey).replaceAll("%2F", "/")}`,
              Key: destinationKey,
            }),
          ),
        catch: (error) =>
          new S3Error({
            cause: new GenericS3ErrorCause({
              originalError: Option.some(error),
              message: "Failed to promote an agent attachment",
              method: "copyAgentAttachment",
            }),
          }),
      });
    });

    const deleteAgentAttachment = Effect.fn("s3.deleteAgentAttachment")(function* (key: string) {
      yield* Effect.tryPromise({
        try: () =>
          agentAttachmentsClient.send(
            new DeleteObjectCommand({ Bucket: agentAttachmentsBucket, Key: key }),
          ),
        catch: (error) =>
          new S3Error({ cause: new S3DeleteCause({ originalError: Option.some(error) }) }),
      });
    });

    const getAgentAttachment = Effect.fn("s3.getAgentAttachment")(function* (
      key: string,
      options?: GetAgentAttachmentOptions,
    ) {
      const command = new GetObjectCommand({
        Bucket: agentAttachmentsBucket,
        Key: key,
        ResponseContentDisposition: options?.fileName
          ? buildContentDisposition(options.fileName, options.disposition ?? "attachment")
          : undefined,
        ResponseContentType: options?.responseContentType,
      });

      return yield* Effect.tryPromise({
        try: () =>
          getSignedUrl(agentAttachmentsClient, command, {
            expiresIn: options?.expiresIn ?? AGENT_ATTACHMENT_URL_EXPIRY_SECONDS,
          }),
        catch: (error) =>
          new S3Error({ cause: new SignedUrlCause({ originalError: Option.some(error) }) }),
      });
    });

    const readAgentAttachment = Effect.fn("s3.readAgentAttachment")(function* (key: string) {
      return yield* readObject({
        bucket: agentAttachmentsBucket,
        client: agentAttachmentsClient,
        key,
        method: "readAgentAttachment",
      });
    });

    return {
      uploadFile,
      getFile,
      getFileIfKey,
      deleteFile,
      deleteFiles,
      listKeys,
      readFile,
      copyFile,
      agentAttachmentsBucket,
      createAgentAttachmentUpload,
      createSlackExportUpload,
      headObject,
      streamObject,
      uploadAgentAttachment,
      headAgentAttachment,
      copyAgentAttachment,
      deleteAgentAttachment,
      getAgentAttachment,
      readAgentAttachment,
    };
  }),
}) {}
