import { posix } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser, S3Service } from "@reintersect/effect/services";
import { Effect, Layer, Ref } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingConversationContext } from "./context";
import { PublishFilesLive } from "./handlers";

const REPOSITORY_WORK_DIR = "/vercel/sandbox/repositories/acme-widget";

const fixture = (byteSize = 4) => {
  const paths: Array<{ path: string }> = [];
  const reads: Array<string> = [];
  const uploaded: Array<{ key: string; file: Uint8Array }> = [];
  const events: Array<{ name: string; properties: unknown }> = [];
  const attachments: Array<{ data: Record<string, unknown> }> = [];
  const replyMessageId = Ref.unsafeMake("message");
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, { userId: "user", orgId: "org", memberId: "member" }),
    Layer.succeed(CodingConversationContext, {
      conversationId: "conversation",
      assistantMessageId: replyMessageId,
    }),
    Layer.succeed(CodingWorkspace, {
      filePath: (input: { path: string }) =>
        Effect.sync(() => {
          paths.push(input);
          return {
            absolute: posix.resolve(REPOSITORY_WORK_DIR, input.path),
            sandbox: {
              executeCommand: () => Effect.succeed({ exitCode: 0, stdout: String(byteSize) }),
              readBinaryFile: ({ path }: { path: string }) =>
                Effect.sync(() => {
                  reads.push(path);

                  return new Uint8Array([37, 80, 68, 70]);
                }),
            },
          };
        }),
    } as unknown as CodingWorkspace),
    Layer.succeed(PrismaService, {
      memberAgentConversationAttachment: {
        findMany: () => Effect.succeed([]),
        create: (args: { data: Record<string, unknown> }) =>
          Effect.sync(() => {
            attachments.push(args);
          }),
      },
      fileUpload: { create: () => Effect.void },
      $transaction: (effect: Effect.Effect<unknown>) => effect,
    } as unknown as PrismaService),
    Layer.succeed(S3Service, {
      agentAttachmentsBucket: "test-attachments",
      uploadAgentAttachment: (input: { key: string; file: Uint8Array }) =>
        Effect.sync(() => {
          uploaded.push(input);
        }),
      deleteAgentAttachment: () => Effect.void,
    } as unknown as S3Service),
    Layer.succeed(AnalyticsService, {
      sessionFromCtx: () => ({
        capture: (name: string, properties: unknown) =>
          Effect.sync(() => {
            events.push({ name, properties });
          }),
      }),
    } as unknown as AnalyticsService),
  );
  return { layer, paths, reads, uploaded, events, attachments, replyMessageId };
};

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
    const test = fixture(251 * 1024 * 1024);
    return Effect.gen(function* () {
      const error = yield* PublishFilesLive({ paths: ["/tmp/large.pdf"] }).pipe(Effect.flip);
      expect(error).toMatchObject({ code: "OUTPUT_LIMIT_EXCEEDED" });
      expect(test.uploaded).toEqual([]);
      expect(test.events).toEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});
