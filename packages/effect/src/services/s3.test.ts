import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { describe, expect, it } from "@effect/vitest";
import { Array, ConfigProvider, Effect } from "effect";
import { afterEach, vi } from "vitest";
import { createPutObjectCommand, S3Service } from "#services/s3/index";
import { S3Test, S3TestLayer } from "#testFixtures/s3";

const TestConfigProvider = ConfigProvider.fromMap(
  new Map([
    ["R2_ACCESS_KEY_ID", "test-access-key"],
    ["R2_SECRET_ACCESS_KEY", "test-secret-key"],
    ["R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
    ["APHRODITE_BUCKET_NAME", "test-private-bucket"],
    ["APOLLO_BUCKET_NAME", "test-public-bucket"],
    ["APP_STAGE", "dev"],
    ["AGENT_ATTACHMENTS_R2_ACCESS_KEY_ID", "test-attachment-access-key"],
    ["AGENT_ATTACHMENTS_R2_SECRET_ACCESS_KEY", "test-attachment-secret-key"],
    ["AGENT_ATTACHMENTS_R2_ENDPOINT", "https://example.r2.cloudflarestorage.com"],
  ]),
);

const stubSend = (respond: (command: unknown) => Promise<unknown>) =>
  vi.spyOn(S3Client.prototype, "send").mockImplementation(respond as never);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("S3Service.getFile", () => {
  it.effect("sets the validated content type on upload commands", () =>
    Effect.gen(function* () {
      const command = yield* createPutObjectCommand({
        bucket: "private-bucket",
        contentLength: 3,
        contentType: "image/png",
        file: new Uint8Array([1, 2, 3]),
        key: "workspace/files/file-id",
      });

      expect(command.input).toMatchObject({
        Bucket: "private-bucket",
        ContentLength: 3,
        ContentType: "image/png",
        Key: "workspace/files/file-id",
      });
    }),
  );

  it.effect(
    "includes a cache policy in private presigned URLs when requested",
    Effect.fn(
      function* () {
        const s3 = yield* S3Service;
        const cacheControl = "private, max-age=601200";

        const signedUrl = yield* s3.getFile({
          key: "org/files/image-id",
          cdn: "aphrodite",
          expireIn: 604_800,
          cacheControl,
        });

        expect(new URL(signedUrl).searchParams.get("response-cache-control")).toBe(cacheControl);
      },
      Effect.provide(S3Service.Default),
      Effect.withConfigProvider(TestConfigProvider),
    ),
  );
});

describe("S3Service.uploadFile", () => {
  it.effect("carries the cache policy into put commands", () =>
    Effect.gen(function* () {
      const command = yield* createPutObjectCommand({
        bucket: "public-bucket",
        cacheControl: "public, max-age=31536000, immutable",
        file: new Uint8Array([1]),
        key: "org/files/file-id/__v/w128.webp",
      });

      expect(command.input.CacheControl).toBe("public, max-age=31536000, immutable");
    }),
  );

  it.effect(
    "sends the requested cache policy to the resolved bucket",
    Effect.fn(
      function* () {
        const s3 = yield* S3Service;
        const send = stubSend(() => Promise.resolve({ $metadata: {} }));

        yield* s3.uploadFile({
          key: "workspace/files/file-id",
          file: new Uint8Array([1, 2, 3]),
          cacheControl: "public, max-age=31536000, immutable",
        });

        const inputs = send.mock.calls.flatMap(([sent]) =>
          sent instanceof PutObjectCommand ? [sent.input] : [],
        );
        expect(inputs).toHaveLength(1);
        expect(inputs[0]).toMatchObject({
          Bucket: "test-public-bucket",
          CacheControl: "public, max-age=31536000, immutable",
        });
      },
      Effect.provide(S3Service.Default),
      Effect.withConfigProvider(TestConfigProvider),
    ),
  );
});

describe("S3Service.deleteFiles", () => {
  it.effect(
    "splits keys into quiet batches of at most one thousand",
    Effect.fn(
      function* () {
        const s3 = yield* S3Service;
        const send = stubSend(() => Promise.resolve({ $metadata: {} }));
        const keys = Array.makeBy(1500, (index) => `workspace/files/file-${index}`);

        yield* s3.deleteFiles({ keys });

        const batches = send.mock.calls.flatMap(([sent]) =>
          sent instanceof DeleteObjectsCommand ? [sent.input] : [],
        );
        expect(batches.map((batch) => batch.Delete?.Objects?.length)).toStrictEqual([1000, 500]);
        expect(batches.map((batch) => batch.Bucket)).toStrictEqual([
          "test-private-bucket",
          "test-private-bucket",
        ]);
        expect(batches.map((batch) => batch.Delete?.Quiet)).toStrictEqual([true, true]);
        expect(batches[0]?.Delete?.Objects?.[0]).toStrictEqual({ Key: "workspace/files/file-0" });
      },
      Effect.provide(S3Service.Default),
      Effect.withConfigProvider(TestConfigProvider),
    ),
  );

  it.effect(
    "never reaches the client for an empty key set",
    Effect.fn(
      function* () {
        const s3 = yield* S3Service;
        const send = stubSend(() => Promise.resolve({ $metadata: {} }));

        yield* s3.deleteFiles({ keys: [] });

        expect(send).not.toHaveBeenCalled();
      },
      Effect.provide(S3Service.Default),
      Effect.withConfigProvider(TestConfigProvider),
    ),
  );

  it.effect(
    "fails with a delete cause when the response reports per-key errors",
    Effect.fn(
      function* () {
        const s3 = yield* S3Service;
        stubSend(() =>
          Promise.resolve({
            $metadata: {},
            Errors: [{ Key: "workspace/files/file-0", Code: "AccessDenied" }],
          }),
        );

        const error = yield* s3
          .deleteFiles({ keys: ["workspace/files/file-0"], bucket: "apollo" })
          .pipe(Effect.flip);

        expect(error.cause._tag).toBe("S3DeleteCause");
      },
      Effect.provide(S3Service.Default),
      Effect.withConfigProvider(TestConfigProvider),
    ),
  );
});

describe("S3Service.listKeys", () => {
  it.effect(
    "follows continuation tokens until the listing is complete",
    Effect.fn(
      function* () {
        const s3 = yield* S3Service;
        const send = stubSend((command) =>
          Promise.resolve(
            command instanceof ListObjectsV2Command && command.input.ContinuationToken === "page-2"
              ? { IsTruncated: false, Contents: [{ Key: "org/files/a/__v/w256.webp" }] }
              : {
                  IsTruncated: true,
                  NextContinuationToken: "page-2",
                  Contents: [
                    { Key: "org/files/a/__v/w64.webp" },
                    { Key: "org/files/a/__v/w128.webp" },
                  ],
                },
          ),
        );

        const keys = yield* s3.listKeys({ bucket: "apollo", prefix: "org/files/a/__v/" });

        const inputs = send.mock.calls.flatMap(([sent]) =>
          sent instanceof ListObjectsV2Command ? [sent.input] : [],
        );
        expect(keys).toStrictEqual([
          "org/files/a/__v/w64.webp",
          "org/files/a/__v/w128.webp",
          "org/files/a/__v/w256.webp",
        ]);
        expect(inputs).toMatchObject([
          {
            Bucket: "test-public-bucket",
            Prefix: "org/files/a/__v/",
            ContinuationToken: undefined,
          },
          { Bucket: "test-public-bucket", Prefix: "org/files/a/__v/", ContinuationToken: "page-2" },
        ]);
      },
      Effect.provide(S3Service.Default),
      Effect.withConfigProvider(TestConfigProvider),
    ),
  );

  it.effect(
    "maps a rejected listing to a list cause",
    Effect.fn(
      function* () {
        const s3 = yield* S3Service;
        stubSend(() => Promise.reject(new Error("offline")));

        const error = yield* s3.listKeys({ bucket: "apollo", prefix: "org/" }).pipe(Effect.flip);

        expect(error.cause._tag).toBe("S3ListCause");
      },
      Effect.provide(S3Service.Default),
      Effect.withConfigProvider(TestConfigProvider),
    ),
  );
});

describe("S3TestLayer", () => {
  it.effect(
    "lists recorded uploads under a prefix minus deleted keys",
    Effect.fn(function* () {
      const s3 = yield* S3Service;
      const test = yield* S3Test;

      yield* Effect.forEach(
        ["org/files/a/__v/w64.webp", "org/files/a/__v/w128.webp", "org/files/b/__v/w64.webp"],
        (key) => s3.uploadFile({ key, file: new Uint8Array(), cacheControl: "immutable" }),
        { discard: true },
      );
      yield* s3.deleteFiles({ keys: ["org/files/a/__v/w64.webp"], bucket: "apollo" });

      const keys = yield* s3.listKeys({ bucket: "apollo", prefix: "org/files/a/" });
      const uploads = yield* test.getUploadedFiles;

      expect(keys).toStrictEqual(["org/files/a/__v/w128.webp"]);
      expect(uploads.map((file) => file.cacheControl)).toStrictEqual([
        "immutable",
        "immutable",
        "immutable",
      ]);
    }, Effect.provide(S3TestLayer)),
  );
});
