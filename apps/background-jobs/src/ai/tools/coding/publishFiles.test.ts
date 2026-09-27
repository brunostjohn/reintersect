import type { TransformTarget } from "#exports/transformImage";
import { posix } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { S3Error, S3UploadCause } from "@reintersect/effect/errors";
import { VercelSandboxOperationFailedError } from "@reintersect/effect/services";
import { Effect, Layer, Option, Ref } from "effect";
import { AddJobError } from "#exports/errors/index";
import { CodingWorkspace } from "#services/codingWorkspace";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";
import { publishFixture } from "#testFixtures/publish";
import { VideoScheduling } from "#videos/scheduling";
import { normalizeCodingToolFailure, PublishFilesLive } from "./handlers";

const REPOSITORY_WORK_DIR = "/reintersect/sandbox/repositories/acme-widget";

interface FixtureOptions {
  readonly byteSize?: number;
  readonly fileExitCode?: number;
  readonly similarPaths?: ReadonlyArray<string>;
  readonly readBinaryFile?: Effect.Effect<Uint8Array, unknown>;
  readonly s3?: Readonly<Record<string, unknown>>;
}

const fixture = ({
  byteSize = 4,
  fileExitCode = 0,
  similarPaths = [],
  readBinaryFile,
  s3,
}: FixtureOptions = {}) => {
  const paths: Array<{ path: string }> = [];
  const reads: Array<string> = [];
  const publish = publishFixture({ s3 });
  const layer = Layer.merge(
    publish.layer,
    Layer.succeed(CodingWorkspace, {
      filePath: (input: { path: string }) =>
        Effect.sync(() => {
          paths.push(input);
          const absolute = posix.resolve(REPOSITORY_WORK_DIR, input.path);

          return {
            absolute,
            display: absolute,
            relative: posix.relative(REPOSITORY_WORK_DIR, absolute),
            root: REPOSITORY_WORK_DIR,
            sandbox: {
              executeCommand: ({ command }: { command: string }) =>
                Effect.succeed(
                  command.includes("similar-paths")
                    ? { exitCode: 0, stdout: similarPaths.join("\n") }
                    : { exitCode: fileExitCode, stdout: String(byteSize) },
                ),
              readBinaryFile: ({ path }: { path: string }) =>
                Effect.sync(() => {
                  reads.push(path);
                }).pipe(Effect.andThen(readBinaryFile ?? Effect.succeed(PDF_MAGIC))),
            },
          };
        }),
    } as unknown as CodingWorkspace),
  );
  return { ...publish, layer, paths, reads };
};

const PDF_MAGIC = new Uint8Array([37, 80, 68, 70]);

describe("PublishFiles", () => {
  it.scoped(
    "publishes a standalone PDF without opening a repository and retains conversation ownership",
    () => {
      const test = fixture();
      return Effect.gen(function* () {
        const result = yield* PublishFilesLive({ paths: ["/tmp/result.pdf"] });
        expect(test.paths).toEqual([{ path: "/tmp/result.pdf" }]);
        expect(result.files[0]).toMatchObject({
          fileName: "result.pdf",
          mimeType: "application/pdf",
          fileSize: 4,
        });
        expect(test.uploaded[0]?.key).toMatch(/^org\/conversation\/message\//);
        expect(test.events[0]?.name).toBe("agent_files_published");
        expect(JSON.stringify(test.events)).not.toContain("result.pdf");
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.scoped("attaches files to the reply the stream is writing when it is called", () => {
    const test = fixture();
    return Effect.gen(function* () {
      yield* Ref.set(test.replyMessageId, "segment-2");

      yield* PublishFilesLive({ paths: ["/tmp/result.pdf"] });
      expect(test.uploaded[0]?.key).toMatch(/^org\/conversation\/segment-2\//);
      expect(test.attachments[0]?.data).toMatchObject({ assistantMessageId: "segment-2" });
      expect(test.events[0]?.properties).toMatchObject({ assistant_message_id: "segment-2" });
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("publishes a relative path from inside the only open repository", () => {
    const test = fixture();
    return Effect.gen(function* () {
      const result = yield* PublishFilesLive({ paths: ["report.pdf"] });

      expect(test.paths).toEqual([{ path: "report.pdf" }]);
      expect(test.reads).toEqual([`${REPOSITORY_WORK_DIR}/report.pdf`]);
      expect(result.files[0]).toMatchObject({ fileName: "report.pdf" });
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("rejects oversized output before uploading any file", () => {
    const test = fixture({ byteSize: 251 * 1024 * 1024 });
    return Effect.gen(function* () {
      const error = yield* PublishFilesLive({ paths: ["/tmp/large.pdf"] }).pipe(Effect.flip);
      expect(error).toMatchObject({ code: "OUTPUT_LIMIT_EXCEEDED" });
      expect(test.uploaded).toEqual([]);
      expect(test.events).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("names a missing output path and the paths beside it before uploading", () => {
    const test = fixture({ fileExitCode: 2, similarPaths: ["./results.pdf"] });
    return Effect.gen(function* () {
      const error = yield* PublishFilesLive({ paths: ["result.pdf"] }).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "PATH_NOT_FOUND",
        path: `${REPOSITORY_WORK_DIR}/result.pdf`,
        similarPaths: [`${REPOSITORY_WORK_DIR}/results.pdf`],
      });
      expect(test.uploaded).toEqual([]);
      expect(test.attachments).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports an unreadable output file as a recoverable environment failure", () => {
    const test = fixture({
      readBinaryFile: Effect.fail(
        new VercelSandboxOperationFailedError({
          message: "sandbox filesystem offline",
          operation: "filesystem.read",
        }),
      ),
    });
    return Effect.gen(function* () {
      const error = yield* normalizeCodingToolFailure(
        PublishFilesLive({ paths: ["/tmp/result.pdf"] }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "ENVIRONMENT_UNAVAILABLE",
        message: "The coding environment couldn't read an output file.",
        suggestedRecovery: "Wait a moment and publish the files again.",
      });
      expect(test.uploaded).toEqual([]);
      expect(test.attachments).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports a failed upload as a recoverable environment failure", () => {
    const test = fixture({
      s3: {
        uploadAgentAttachment: () =>
          Effect.fail(new S3Error({ cause: new S3UploadCause({ originalError: Option.none() }) })),
      },
    });
    return Effect.gen(function* () {
      const error = yield* normalizeCodingToolFailure(
        PublishFilesLive({ paths: ["/tmp/result.pdf"] }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        code: "ENVIRONMENT_UNAVAILABLE",
        message: "The coding environment couldn't upload an output file.",
        suggestedRecovery: "Publish the files again in a moment.",
      });
      expect(test.attachments).toEqual([]);
      expect(test.events).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("marks transformable files pending and schedules their transforms", () => {
    const test = fixture();
    const created: Array<Record<string, unknown>> = [];
    const scheduled: Array<TransformTarget> = [];
    const layer = Layer.mergeAll(
      test.layer,
      Layer.succeed(PrismaService, {
        memberAgentConversationAttachment: {
          findMany: () => Effect.succeed([]),
          create: () => Effect.void,
        },
        fileUpload: {
          create: ({ data }: { data: Record<string, unknown> }) =>
            Effect.sync(() => {
              created.push(data);
            }),
        },
        $transaction: (effect: Effect.Effect<unknown>) => effect,
      } as unknown as PrismaService),
      Layer.succeed(ImageTransformScheduler, {
        scheduleTransform: (target) =>
          Effect.sync(() => {
            scheduled.push(target);
          }),
      }),
    );

    return Effect.gen(function* () {
      const result = yield* PublishFilesLive({
        paths: ["/tmp/shot.png", "/tmp/result.pdf", "/tmp/deck.key", "/tmp/notes.md"],
      });
      const [image, document, keynote, notes] = result.files;

      expect(created).toMatchObject([
        { mimeType: "image/png", transformStatus: "Pending" },
        { mimeType: "application/pdf", transformStatus: "Pending" },
        { mimeType: "application/vnd.apple.keynote", transformStatus: "Pending" },
        { mimeType: "text/markdown", transformStatus: null },
      ]);
      expect(scheduled).toStrictEqual([
        { _tag: "file", fileUploadId: image?.attachmentId },
        { _tag: "file", fileUploadId: document?.attachmentId },
        { _tag: "file", fileUploadId: keynote?.attachmentId },
      ]);
      expect(notes?.attachmentId).not.toBe(image?.attachmentId);
    }).pipe(Effect.provide(layer));
  });

  it.scoped(
    "publishes office, iWork, web, archive, font, and source files with their media types",
    () => {
      const test = fixture();
      const expected = {
        "report.docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "forecast.xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "deck.pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "letter.odt": "application/vnd.oasis.opendocument.text",
        "budget.numbers": "application/vnd.apple.numbers",
        "essay.pages": "application/vnd.apple.pages",
        "index.html": "text/html",
        "logo.svg": "image/svg+xml",
        "bundle.zip": "application/zip",
        "archive.tar": "application/x-tar",
        "archive.gz": "application/gzip",
        "font.woff2": "font/woff2",
        "config.yml": "application/yaml",
        "script.py": "text/x-python",
        "unknown.bin": "application/octet-stream",
      };

      return Effect.gen(function* () {
        const result = yield* PublishFilesLive({
          paths: Object.keys(expected).map((name) => `/reintersect/out/${name}`),
        });

        expect(
          Object.fromEntries(result.files.map((file) => [file.fileName, file.mimeType])),
        ).toStrictEqual(expected);
        expect(test.events[0]?.properties).toMatchObject({ document_count: 9, image_count: 1 });
      }).pipe(Effect.provide(test.layer));
    },
  );

  it.scoped("schedules one ingest per published video and counts audio and video", () => {
    const test = fixture();
    const ingested: Array<string> = [];
    const layer = Layer.merge(
      test.layer,
      Layer.succeed(VideoScheduling, {
        scheduleIngest: (fileUploadId) =>
          Effect.sync(() => {
            ingested.push(fileUploadId);
          }),
        scheduleTranscriptFetch: () => Effect.void,
      }),
    );

    return Effect.gen(function* () {
      const result = yield* PublishFilesLive({ paths: ["/tmp/demo.mp4", "/tmp/memo.m4a"] });

      expect(ingested).toStrictEqual([result.files[0]?.attachmentId]);
      expect(test.events[0]?.properties).toMatchObject({
        attachment_count: 2,
        video_count: 1,
        audio_count: 1,
        other_count: 0,
      });
    }).pipe(Effect.provide(layer));
  });

  it.scoped("publishes the video when its ingest cannot be queued", () => {
    const test = fixture();
    const layer = Layer.merge(
      test.layer,
      Layer.succeed(VideoScheduling, {
        scheduleIngest: (fileUploadId) =>
          Effect.fail(new AddJobError({ jobId: fileUploadId, originalError: Option.none() })),
        scheduleTranscriptFetch: () => Effect.void,
      }),
    );

    return Effect.gen(function* () {
      const result = yield* PublishFilesLive({ paths: ["/tmp/demo.mp4"] });

      expect(result.files[0]).toMatchObject({ mimeType: "video/mp4" });
      expect(test.attachments).toHaveLength(1);
      expect(test.events[0]?.properties).toMatchObject({ video_count: 1 });
    }).pipe(Effect.provide(layer));
  });
});
