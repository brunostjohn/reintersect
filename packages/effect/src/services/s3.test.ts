import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect } from "effect";
import { createPutObjectCommand, S3Service } from "#services/s3/index";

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
