import type { PutObjectCommandOutput } from "@aws-sdk/client-s3";
import type {
  CopyFileOptions,
  DeleteFilesOptions,
  GetFileOptions,
  ListKeysOptions,
  UploadFileOptions,
} from "#services/s3/index";
import type {
  CopiedS3File,
  DeletedS3File,
  S3TestService,
  SignedS3File,
  StoredS3File,
} from "./types";
import { Array, Context, Effect, Layer, Option, pipe, Ref, Stream } from "effect";
import { GetFileCause, S3Error } from "#errors/s3";
import { S3Service } from "#services/s3/index";

export class S3Test extends Context.Tag("@reintersect/effect/testFixtures/s3")<
  S3Test,
  S3TestService
>() {}

const appendToRef = Effect.fn("s3.test.appendToRef")(function* <A>(
  ref: Ref.Ref<ReadonlyArray<A>>,
  value: A,
): Effect.fn.Return<void> {
  yield* Ref.update(ref, Array.append(value));
});

const getTestFile = Effect.fn("s3.getFile.test")(function* (
  test: S3TestService,
  { key, cdn = "apollo" }: GetFileOptions<string>,
) {
  const resolvedKey = yield* Effect.succeed(key).pipe(
    Effect.andThen(Option.fromNullable),
    Effect.filterOrFail(
      (candidate) => candidate.length > 0,
      () => new S3Error({ cause: new GetFileCause({ message: "Key is required" }) }),
    ),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new S3Error({ cause: new GetFileCause({ message: "Key is required" }) })),
    ),
  );

  yield* test.recordSignedFile({ cdn, key: resolvedKey });

  return `https://${cdn}.cdn.reintersect.com/${resolvedKey}`;
});

const S3TestLive = Layer.effect(
  S3Test,
  Effect.gen(function* () {
    const copiedFiles = yield* Ref.make<ReadonlyArray<CopiedS3File>>(Array.empty());
    const deletedFiles = yield* Ref.make<ReadonlyArray<DeletedS3File>>(Array.empty());
    const signedFiles = yield* Ref.make<ReadonlyArray<SignedS3File>>(Array.empty());
    const uploadedFiles = yield* Ref.make<ReadonlyArray<StoredS3File>>(Array.empty());

    return {
      getCopiedFiles: Ref.get(copiedFiles),
      getDeletedFiles: Ref.get(deletedFiles),
      getSignedFiles: Ref.get(signedFiles),
      getUploadedFiles: Ref.get(uploadedFiles),
      recordCopiedFile: (file) => appendToRef(copiedFiles, file),
      recordDeletedFile: (file) => appendToRef(deletedFiles, file),
      recordSignedFile: (file) => appendToRef(signedFiles, file),
      recordUploadedFile: (file) => appendToRef(uploadedFiles, file),
    } satisfies S3TestService;
  }),
);

const S3ServiceTestLayer = Layer.effect(
  S3Service,
  Effect.gen(function* () {
    const test = yield* S3Test;

    return {
      _tag: "@reintersect/backend/s3/S3Service" as const,
      agentAttachmentsBucket: "agent-attachments-test",
      createAgentAttachmentUpload: ({ key }) =>
        Effect.succeed(`https://uploads.example.test/${key}`),
      createSlackExportUpload: ({ key }) => Effect.succeed(`https://uploads.example.test/${key}`),
      headObject: () => Effect.succeed({ contentLength: 0, etag: "test-etag" }),
      streamObject: () => Stream.empty,
      uploadAgentAttachment: () => Effect.void,
      headAgentAttachment: () =>
        Effect.succeed({
          contentLength: 0,
          contentType: "application/octet-stream",
          etag: "test-etag",
        }),
      copyAgentAttachment: () => Effect.void,
      deleteAgentAttachment: () => Effect.void,
      getAgentAttachment: (key) => Effect.succeed(`https://downloads.example.test/${key}`),
      readAgentAttachment: () => Effect.succeed(new Uint8Array()),
      readFile: () => Effect.succeed(new Uint8Array()),
      copyFile: Effect.fn("s3.copyFile.test")(function* (options: CopyFileOptions) {
        yield* test.recordCopiedFile(options);
      }),
      deleteFile: Effect.fn("s3.deleteFile.test")(function* (
        key: string,
        bucket: "apollo" | "aphrodite" = "aphrodite",
      ) {
        yield* test.recordDeletedFile({ bucket, key });
      }),
      deleteFiles: Effect.fn("s3.deleteFiles.test")(function* ({
        keys,
        bucket = "aphrodite",
      }: DeleteFilesOptions) {
        yield* Effect.forEach(keys, (key) => test.recordDeletedFile({ bucket, key }), {
          discard: true,
        });
      }),
      listKeys: Effect.fn("s3.listKeys.test")(function* ({ bucket, prefix }: ListKeysOptions) {
        const uploaded = yield* test.getUploadedFiles;
        const deleted = yield* test.getDeletedFiles;
        const isDeleted = (key: string) =>
          Array.some(deleted, (file) => file.bucket === bucket && file.key === key);

        return pipe(
          uploaded,
          Array.filter((file) => file.bucket === bucket && file.key.startsWith(prefix)),
          Array.map((file) => file.key),
          Array.filter((key) => !isDeleted(key)),
          Array.dedupe,
        );
      }),
      getFile: (options) => getTestFile(test, options),
      getFileIfKey: (options) =>
        Effect.if(options.key === undefined || options.key === null, {
          onFalse: () => getTestFile(test, options),
          onTrue: () => Effect.succeed(undefined),
        }),
      uploadFile: Effect.fn("s3.uploadFile.test")(function* ({
        key,
        file,
        bucket = "apollo",
        cacheControl,
        contentLength,
        contentType,
      }: UploadFileOptions) {
        yield* test.recordUploadedFile({
          bucket,
          cacheControl,
          contentLength,
          contentType,
          file,
          key,
        });

        return { $metadata: {} } satisfies PutObjectCommandOutput;
      }),
    };
  }),
);

export const S3TestLayer = Layer.mergeAll(
  S3TestLive,
  S3ServiceTestLayer.pipe(Layer.provide(S3TestLive)),
);
