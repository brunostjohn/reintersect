import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService, S3Service, VercelSandbox } from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { TeardownCodingSandbox } from "./teardownCodingSandbox";

vi.mock("#services/codingSandboxTeardown", () => ({
  teardownCodingSandbox: () => Effect.void,
}));

describe("TeardownCodingSandbox", () => {
  it.effect("marks attachments deleted before removing their derivatives and variants", () => {
    const calls: Array<string> = [];
    const record = <A>(call: string, value: A) =>
      Effect.sync(() => {
        calls.push(call);

        return value;
      });
    const layer = Layer.mergeAll(
      Layer.succeed(CodingSandboxRuntime, {} as never),
      Layer.succeed(VercelSandbox, {} as never),
      Layer.succeed(PrismaService, {
        memberAgentConversationAttachment: {
          findMany: () =>
            Effect.succeed([
              {
                fileUpload: {
                  id: "file-1",
                  member: { organizationId: "org-1" },
                  mimeType: "image/png",
                  objectUrl: "org-1/a/file-1",
                  status: "Uploaded",
                },
              },
            ]),
        },
        fileUpload: { updateMany: () => record("fileUpload.updateMany", { count: 1 }) },
        fileUploadDerivative: {
          findUnique: () => record("derivative.findUnique", { thumbnailKey: "org-1/thumbs/1.jpg" }),
          deleteMany: () => record("derivative.deleteMany", { count: 1 }),
        },
      } as never),
      Layer.succeed(S3Service, {
        deleteAgentAttachment: () => record("s3.deleteAgentAttachment", undefined),
        deleteFile: () => record("s3.deleteFile", undefined),
        deleteFiles: () => record("s3.deleteFiles", undefined),
        listKeys: () => record("s3.listKeys", ["org-1/variants/file-1/w320.webp"]),
      } as never),
      Layer.succeed(MeilisearchService, {
        assets: { deleteDocuments: () => Effect.succeed({ taskUid: 1 }) },
        waitForTask: () => Effect.void,
      } as never),
    );

    return Effect.gen(function* () {
      yield* TeardownCodingSandbox.run({ conversationId: "conversation-1" }, Option.none());

      expect(calls).toEqual([
        "s3.deleteAgentAttachment",
        "fileUpload.updateMany",
        "derivative.findUnique",
        "s3.deleteFile",
        "derivative.deleteMany",
        "s3.listKeys",
        "s3.deleteFiles",
      ]);
    }).pipe(Effect.provide(layer));
  });
});
