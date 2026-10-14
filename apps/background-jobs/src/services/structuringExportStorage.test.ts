import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { afterEach, describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Option } from "effect";
import { vi } from "vitest";
import { StructuringExportStorage } from "./structuringExportStorage";

const CONFIGURED = ConfigProvider.fromMap(
  new Map([
    ["STRUCTURING_EXPORT_R2_ENDPOINT", "https://account.r2.cloudflarestorage.com"],
    ["STRUCTURING_EXPORT_R2_BUCKET_NAME", "structuring-exports"],
    ["STRUCTURING_EXPORT_R2_ACCESS_KEY_ID", "test-access-key"],
    ["STRUCTURING_EXPORT_R2_SECRET_ACCESS_KEY", "test-export-secret"],
  ]),
);

const provideStorage =
  (configuration: ConfigProvider.ConfigProvider) =>
  <A, E>(operation: Effect.Effect<A, E, StructuringExportStorage>) =>
    operation.pipe(
      Effect.provide(StructuringExportStorage.Default),
      Effect.withConfigProvider(configuration),
      Effect.scoped,
    );

afterEach(() => vi.restoreAllMocks());

describe("StructuringExportStorage", () => {
  it.effect("is disabled without the bucket config and never sends a request", () => {
    const send = vi.spyOn(S3Client.prototype, "send");

    return Effect.gen(function* () {
      const storage = yield* StructuringExportStorage;

      expect(storage.enabled).toBe(false);
      expect(send).not.toHaveBeenCalled();
    }).pipe(provideStorage(ConfigProvider.fromMap(new Map())));
  });

  it.effect("puts one object with its content type into the export bucket", () => {
    const send = vi.spyOn(S3Client.prototype, "send").mockImplementation(async () => ({}));

    return Effect.gen(function* () {
      const storage = yield* StructuringExportStorage;
      const body = new TextEncoder().encode("{}");

      yield* storage.put({ key: "v1/messages/_SUCCESS", body, contentType: "text/plain" });

      expect(storage.enabled).toBe(true);
      expect(send).toHaveBeenCalledOnce();
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(PutObjectCommand);
      expect(send.mock.calls[0]?.[0].input).toEqual({
        Bucket: "structuring-exports",
        Key: "v1/messages/_SUCCESS",
        Body: body,
        ContentType: "text/plain",
      });
    }).pipe(provideStorage(CONFIGURED));
  });

  it.effect("reads a missing object as none and a denied one as a safe error", () => {
    const send = vi
      .spyOn(S3Client.prototype, "send")
      .mockRejectedValueOnce(
        new S3ServiceException({
          name: "NotFound",
          $fault: "client",
          $metadata: { httpStatusCode: 404 },
          message: "missing",
        }),
      )
      .mockRejectedValueOnce(
        new S3ServiceException({
          name: "AccessDenied",
          $fault: "client",
          $metadata: { httpStatusCode: 403 },
          message: "test-export-secret",
        }),
      );

    return Effect.gen(function* () {
      const storage = yield* StructuringExportStorage;

      expect(yield* storage.head("missing")).toEqual(Option.none());

      const failure = yield* storage.head("denied").pipe(Effect.flip);

      expect(failure).toMatchObject({
        _tag: "StructuringExportStorageError",
        operation: "head",
        notFound: false,
      });
      expect(JSON.stringify(failure)).not.toContain("test-export-secret");
      expect(send.mock.calls.map(([command]) => command.constructor)).toEqual([
        HeadObjectCommand,
        HeadObjectCommand,
      ]);
    }).pipe(provideStorage(CONFIGURED));
  });
});
