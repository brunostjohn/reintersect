import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  HeadObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Option } from "effect";
import { vi } from "vitest";
import { CodingCacheStorage } from "./codingCacheStorage";

const CONFIGURATION = ConfigProvider.fromMap(
  new Map([
    ["CODING_CACHE_R2_ENDPOINT", "https://account.r2.cloudflarestorage.com"],
    ["CODING_CACHE_R2_BUCKET_NAME", "cache-bucket"],
    ["CODING_CACHE_R2_ACCESS_KEY_ID", "test-access-key"],
    ["CODING_CACHE_R2_SECRET_ACCESS_KEY", "test-parent-secret"],
    ["APP_ENV", "production"],
    ["APP_STAGE", "dev"],
  ]),
);

const provideStorage = <A, E>(operation: Effect.Effect<A, E, CodingCacheStorage>) =>
  operation.pipe(
    Effect.provide(CodingCacheStorage.Default),
    Effect.withConfigProvider(CONFIGURATION),
    Effect.scoped,
  );

afterEach(() => vi.restoreAllMocks());

describe("R2 cache storage metadata and signing", () => {
  it.effect(
    "signs exact object URLs for 15 minutes without fetching or sending object bytes",
    () => {
      const send = vi.spyOn(S3Client.prototype, "send");

      return Effect.gen(function* () {
        const storage = yield* CodingCacheStorage;
        const key = "v1/workspace/repository/cache/current.tar.gz";
        const download = new URL(yield* storage.downloadUrl(key));
        const upload = new URL(yield* storage.uploadUrl(key));
        const other = new URL(
          yield* storage.downloadUrl("v1/another-workspace/repository/cache/current.tar.gz"),
        );
        const part = new URL(yield* storage.partUrl({ key, uploadId: "upload-id", partNumber: 7 }));

        expect(download.pathname).toBe(`/cache-bucket/${key}`);
        expect(upload.pathname).toBe(download.pathname);
        expect(download.searchParams.get("X-Amz-Expires")).toBe("900");
        expect(upload.searchParams.get("X-Amz-Expires")).toBe("900");
        expect(download.searchParams.get("X-Amz-Signature")).not.toBe(
          upload.searchParams.get("X-Amz-Signature"),
        );
        expect(download.searchParams.get("X-Amz-Signature")).not.toBe(
          other.searchParams.get("X-Amz-Signature"),
        );
        expect(part.searchParams.get("uploadId")).toBe("upload-id");
        expect(part.searchParams.get("partNumber")).toBe("7");
        expect(download.toString()).not.toContain("test-parent-secret");
        expect(send).not.toHaveBeenCalled();
      }).pipe(provideStorage);
    },
  );

  it.effect("uses only HEAD for object metadata and never returns payload bodies", () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockImplementation(async () => ({
      ContentLength: 123,
      ETag: '"etag"',
      Body: "must never reach the worker result",
    }));

    return Effect.gen(function* () {
      const storage = yield* CodingCacheStorage;
      expect(yield* storage.head("exact-key")).toEqual(Option.some({ bytes: 123, etag: '"etag"' }));
      expect(send).toHaveBeenCalledOnce();
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(HeadObjectCommand);
      expect(send.mock.calls[0]?.[0].input).toEqual({ Bucket: "cache-bucket", Key: "exact-key" });
    }).pipe(provideStorage);
  });

  it.effect("distinguishes missing objects from denied access without exposing SDK errors", () => {
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockRejectedValueOnce(
        new S3ServiceException({
          name: "NoSuchKey",
          $fault: "client",
          $metadata: { httpStatusCode: 404 },
          message: "private object path",
        }),
      )
      .mockRejectedValueOnce(
        new S3ServiceException({
          name: "AccessDenied",
          $fault: "client",
          $metadata: { httpStatusCode: 403 },
          message: "test-parent-secret",
        }),
      );

    return Effect.gen(function* () {
      const storage = yield* CodingCacheStorage;
      expect(yield* storage.head("missing")).toEqual(Option.none());
      const failure = yield* storage.head("denied").pipe(Effect.flip);
      expect(failure).toMatchObject({
        _tag: "CodingCacheStorageError",
        operation: "head",
        notFound: false,
      });
      expect(JSON.stringify(failure)).not.toContain("test-parent-secret");
      expect(send).toHaveBeenCalledTimes(2);
    }).pipe(provideStorage);
  });

  it.effect("initiates, completes, and aborts multipart operations with metadata only", () => {
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockImplementation(async () => ({ UploadId: "upload-id" }));

    return Effect.gen(function* () {
      const storage = yield* CodingCacheStorage;
      const uploadId = yield* storage.begin("exact-key");
      const parts = [
        { PartNumber: 1, ETag: '"part-1"' },
        { PartNumber: 2, ETag: '"part-2"' },
      ];
      yield* storage.complete({ key: "exact-key", uploadId, parts });
      yield* storage.abort("exact-key", uploadId);

      expect(send.mock.calls.map(([command]) => command.constructor)).toEqual([
        CreateMultipartUploadCommand,
        CompleteMultipartUploadCommand,
        AbortMultipartUploadCommand,
      ]);
      expect(send.mock.calls.map(([command]) => command.input)).toEqual([
        { Bucket: "cache-bucket", Key: "exact-key" },
        {
          Bucket: "cache-bucket",
          Key: "exact-key",
          UploadId: "upload-id",
          MultipartUpload: { Parts: parts },
        },
        { Bucket: "cache-bucket", Key: "exact-key", UploadId: "upload-id" },
      ]);
      expect(send.mock.calls.every(([command]) => !("Body" in command.input))).toBe(true);
    }).pipe(provideStorage);
  });
});
