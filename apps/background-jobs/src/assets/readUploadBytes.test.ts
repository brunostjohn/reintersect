import { describe, expect, it } from "@effect/vitest";
import { S3Service } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect, Exit, Layer } from "effect";
import { readUploadBytes } from "#assets/readUploadBytes";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const RecordingS3Layer = Layer.effect(
  S3Service,
  Effect.map(S3Service, (s3) =>
    S3Service.make({
      ...s3,
      readFile: ({ bucket, key }) => Effect.succeed(encoder.encode(`${bucket}:${key}`)),
      readAgentAttachment: (key) => Effect.succeed(encoder.encode(`agent:${key}`)),
    }),
  ),
).pipe(Layer.provide(S3TestLayer));

const readAs = (bucket: string) =>
  readUploadBytes({ bucket, objectUrl: "org/object.png" }).pipe(
    Effect.map((bytes) => decoder.decode(bytes)),
  );

describe("readUploadBytes", () => {
  it.effect("reads post and comment uploads from the aphrodite bucket", () =>
    Effect.gen(function* () {
      expect(yield* readAs("aphrodite")).toBe("aphrodite:org/object.png");
    }).pipe(Effect.provide(RecordingS3Layer)),
  );

  it.effect("reads apollo uploads from the apollo bucket", () =>
    Effect.gen(function* () {
      expect(yield* readAs("apollo")).toBe("apollo:org/object.png");
    }).pipe(Effect.provide(RecordingS3Layer)),
  );

  it.effect("reads the agent attachments bucket with the agent client", () =>
    Effect.gen(function* () {
      const { agentAttachmentsBucket } = yield* S3Service;

      expect(yield* readAs(agentAttachmentsBucket)).toBe("agent:org/object.png");
    }).pipe(Effect.provide(RecordingS3Layer)),
  );

  it.effect("reports seed fixtures as missing objects", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(readAs("seed-fixtures"));

      expect(error.cause._tag).toBe("MissingObjectCause");
    }).pipe(Effect.provide(RecordingS3Layer)),
  );

  it.effect("reports mux-hosted uploads as missing objects", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(readAs("mux"));

      expect(Exit.isFailure(exit) && exit.cause._tag === "Fail").toBe(true);
      expect(
        Exit.match(exit, {
          onFailure: (cause) => cause._tag === "Fail" && cause.error.cause._tag,
          onSuccess: () => undefined,
        }),
      ).toBe("MissingObjectCause");
    }).pipe(Effect.provide(RecordingS3Layer)),
  );

  it.effect("treats an unknown bucket as a defect", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(readAs("somewhere-else"));

      expect(Exit.isFailure(exit) && !Exit.isInterrupted(exit)).toBe(true);
      expect(Exit.isFailure(exit) && exit.cause._tag === "Die").toBe(true);
    }).pipe(Effect.provide(RecordingS3Layer)),
  );
});
