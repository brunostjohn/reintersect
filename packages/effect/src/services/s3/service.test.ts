import { NoSuchKey, S3Client, S3ServiceException } from "@aws-sdk/client-s3";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { afterEach, vi } from "vitest";
import { S3Service } from "#services/s3/index";

const S3_CONFIG = ConfigProvider.fromMap(
  new Map([
    ["R2_ACCESS_KEY_ID", "test-access-key"],
    ["R2_SECRET_ACCESS_KEY", "test-secret"],
    ["R2_ENDPOINT", "https://r2.example.test"],
    ["APHRODITE_BUCKET_NAME", "aphrodite-test"],
    ["APOLLO_BUCKET_NAME", "apollo-test"],
    ["APP_STAGE", "test"],
    ["AGENT_ATTACHMENTS_R2_ACCESS_KEY_ID", "agent-access-key"],
    ["AGENT_ATTACHMENTS_R2_SECRET_ACCESS_KEY", "agent-secret"],
    ["AGENT_ATTACHMENTS_R2_ENDPOINT", "https://agent-r2.example.test"],
  ]),
);

const S3Layer = S3Service.Default.pipe(Layer.provide(Layer.setConfigProvider(S3_CONFIG)));

const stubSend = (outcome: () => Promise<unknown>) =>
  vi.spyOn(S3Client.prototype, "send").mockImplementation(outcome as never);

const readFailure = (read: (s3: S3Service) => Effect.Effect<Uint8Array, unknown>) =>
  Effect.gen(function* () {
    const s3 = yield* S3Service;

    return yield* Effect.flip(read(s3));
  }).pipe(Effect.provide(S3Layer));

describe("S3Service reads", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("returns the object bytes", () =>
    Effect.gen(function* () {
      stubSend(async () => ({
        Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3]) },
      }));
      const s3 = yield* S3Service;

      const bytes = yield* s3.readFile({ bucket: "aphrodite", key: "org/file.png" });

      expect(bytes).toEqual(new Uint8Array([1, 2, 3]));
    }).pipe(Effect.provide(S3Layer)),
  );

  it.effect("maps NoSuchKey to a missing object cause", () =>
    Effect.gen(function* () {
      stubSend(() =>
        Promise.reject(new NoSuchKey({ $metadata: { httpStatusCode: 404 }, message: "missing" })),
      );

      const error = yield* readFailure((s3) =>
        s3.readFile({ bucket: "apollo", key: "org/missing.png" }),
      );

      expect(error).toMatchObject({ cause: { _tag: "MissingObjectCause" } });
    }),
  );

  it.effect("maps a 404 agent attachment read to a missing object cause", () =>
    Effect.gen(function* () {
      stubSend(() =>
        Promise.reject(
          new S3ServiceException({
            $fault: "client",
            $metadata: { httpStatusCode: 404 },
            name: "NotFound",
          }),
        ),
      );

      const error = yield* readFailure((s3) => s3.readAgentAttachment("org/missing.pdf"));

      expect(error).toMatchObject({ cause: { _tag: "MissingObjectCause" } });
    }),
  );

  it.effect("keeps transient failures as generic read failures", () =>
    Effect.gen(function* () {
      stubSend(() =>
        Promise.reject(
          new S3ServiceException({
            $fault: "server",
            $metadata: { httpStatusCode: 503 },
            name: "SlowDown",
          }),
        ),
      );

      const error = yield* readFailure((s3) =>
        s3.readFile({ bucket: "aphrodite", key: "org/file.png" }),
      );

      expect(error).toMatchObject({
        cause: { _tag: "GenericS3ErrorCause", method: "readFile" },
      });
    }),
  );
});
