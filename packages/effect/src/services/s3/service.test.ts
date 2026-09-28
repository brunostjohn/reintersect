import { NoSuchKey, S3Client, S3ServiceException } from "@aws-sdk/client-s3";
import { describe, expect, it } from "@effect/vitest";
import { Chunk, ConfigProvider, Effect, Layer, Stream } from "effect";
import { afterEach, vi } from "vitest";
import { type GetFileOptions, inlineResponseContentType, S3Service } from "#services/s3/index";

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

const presignedParams = (
  options: Pick<GetFileOptions<string>, "disposition" | "responseContentType">,
) =>
  Effect.gen(function* () {
    const s3 = yield* S3Service;

    const url = yield* s3.getFile({
      ...options,
      cdn: "aphrodite",
      fileName: "report.pdf",
      key: "org/report.pdf",
    });
    return new URL(url).searchParams;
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

describe("S3Service presigned downloads", () => {
  it.effect("keeps attachment as the default disposition", () =>
    Effect.gen(function* () {
      const params = yield* presignedParams({});

      expect(params.get("response-content-disposition")).toMatch(/^attachment;/);
      expect(params.has("response-content-type")).toBe(false);
    }),
  );

  it.effect("serves inline with the requested response content type", () =>
    Effect.gen(function* () {
      const params = yield* presignedParams({
        disposition: "inline",
        responseContentType: "text/plain; charset=utf-8",
      });

      expect(params.get("response-content-disposition")).toMatch(/^inline;/);
      expect(params.get("response-content-type")).toBe("text/plain; charset=utf-8");
    }),
  );

  it.effect("serves agent attachments inline when asked", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Service;

      const url = yield* s3.getAgentAttachment("org/report.pdf", {
        disposition: "inline",
        fileName: "report.pdf",
      });

      expect(new URL(url).searchParams.get("response-content-disposition")).toMatch(/^inline;/);
    }).pipe(Effect.provide(S3Layer)),
  );
});

describe("inlineResponseContentType", () => {
  it("downgrades active content to plain text", () => {
    expect(inlineResponseContentType("text/html")).toBe("text/plain; charset=utf-8");
    expect(inlineResponseContentType("TEXT/HTML; charset=utf-8")).toBe("text/plain; charset=utf-8");
    expect(inlineResponseContentType("image/svg+xml")).toBe("text/plain; charset=utf-8");
  });

  it("leaves passive types to the stored content type", () => {
    expect(inlineResponseContentType("application/pdf")).toBeUndefined();
    expect(inlineResponseContentType("text/plain")).toBeUndefined();
  });
});

describe("S3Service Slack export objects", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.effect("presigns a zip upload on the agent attachment bucket for an hour", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Service;

      const url = new URL(
        yield* s3.createSlackExportUpload({
          key: "slack-exports/org/import/part.zip",
          contentLength: 42,
        }),
      );

      expect(url.hostname).toContain("agent-r2.example.test");
      expect(url.pathname).toContain("slack-exports/org/import/part.zip");
      expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
      expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-length");
    }).pipe(Effect.provide(S3Layer)),
  );

  it.effect("heads an object with its size and unquoted etag", () =>
    Effect.gen(function* () {
      const send = stubSend(async () => ({ ContentLength: 42, ETag: '"abc"' }));
      const s3 = yield* S3Service;

      const head = yield* s3.headObject({ bucket: "agentAttachments", key: "slack-exports/a.zip" });

      expect(head).toEqual({ contentLength: 42, etag: "abc" });
      expect(send.mock.calls[0]?.[0]).toMatchObject({
        input: { Bucket: s3.agentAttachmentsBucket, Key: "slack-exports/a.zip" },
      });
    }).pipe(Effect.provide(S3Layer)),
  );

  it.effect("heads an agent attachment through the same request with its content type", () =>
    Effect.gen(function* () {
      const send = stubSend(async () => ({
        ContentLength: 7,
        ContentType: "image/png",
        ETag: '"def"',
      }));
      const s3 = yield* S3Service;

      const head = yield* s3.headAgentAttachment("attachments/a.png");

      expect(head).toEqual({ contentLength: 7, contentType: "image/png", etag: "def" });
      expect(send.mock.calls[0]?.[0]).toMatchObject({
        input: { Bucket: s3.agentAttachmentsBucket, Key: "attachments/a.png" },
      });
    }).pipe(Effect.provide(S3Layer)),
  );

  it.effect("maps a missing head to a missing object cause", () =>
    Effect.gen(function* () {
      stubSend(() =>
        Promise.reject(new NoSuchKey({ $metadata: { httpStatusCode: 404 }, message: "missing" })),
      );
      const s3 = yield* S3Service;

      const error = yield* Effect.flip(s3.headObject({ bucket: "aphrodite", key: "missing" }));

      expect(error).toMatchObject({ cause: { _tag: "MissingObjectCause" } });
    }).pipe(Effect.provide(S3Layer)),
  );

  it.effect("streams an object body", () =>
    Effect.gen(function* () {
      stubSend(async () => ({
        Body: {
          transformToWebStream: () =>
            new ReadableStream<Uint8Array>({
              start: (controller) => {
                controller.enqueue(new Uint8Array([1, 2]));
                controller.enqueue(new Uint8Array([3]));
                controller.close();
              },
            }),
        },
      }));
      const s3 = yield* S3Service;

      const chunks = yield* Stream.runCollect(
        s3.streamObject({ bucket: "agentAttachments", key: "slack-exports/a.zip" }),
      );

      expect(Chunk.toReadonlyArray(chunks)).toEqual([new Uint8Array([1, 2]), new Uint8Array([3])]);
    }).pipe(Effect.provide(S3Layer)),
  );
});
