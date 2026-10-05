import { executeTool } from "@ai-sdk/provider-utils";
import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { jsonSchema, tool } from "ai";
import { Effect, Layer, Runtime, Schema } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingWorkspace } from "#services/codingWorkspace";
import {
  HARNESS_IMAGES_DIRECTORY,
  HARNESS_IMAGES_NOTE,
  HARNESS_IMAGES_UNAVAILABLE_NOTE,
  sandboxImageResult,
  withSandboxImages,
} from "./harnessImages";

interface WrittenFile {
  readonly path: string;
  readonly content: Uint8Array;
}

class DiskFullError extends Schema.TaggedError<DiskFullError>()("DiskFullError", {}) {}

const PNG = new Uint8Array([137, 80, 78, 71]);
const JPEG = new Uint8Array([255, 216, 255]);

const workspaceFixture = (writable: boolean) => {
  const commands: Array<string> = [];
  const written: Array<WrittenFile> = [];
  const layer = Layer.succeed(CodingWorkspace, {
    filePath: ({ path }: { readonly path: string }) =>
      Effect.succeed({
        absolute: path,
        display: path,
        sandbox: {
          executeCommand: ({ command }: { readonly command: string }) =>
            Effect.sync(() => {
              commands.push(command);

              return { exitCode: 0, stdout: "", stderr: "", output: "" };
            }),
          writeFiles: (files: ReadonlyArray<WrittenFile>) =>
            writable
              ? Effect.sync(() => {
                  written.push(...files);
                })
              : Effect.fail(new DiskFullError()),
        },
      }),
  } as unknown as CodingWorkspace).pipe(
    Layer.merge(
      Layer.mergeAll(
        Layer.succeed(CurrentUser, { memberId: "member", orgId: "org", userId: "user" }),
        Layer.succeed(CodingConversationContext, { conversationId: "conversation" }),
      ),
    ),
  );

  return { commands, layer, written };
};

const screenshotContent = {
  type: "content" as const,
  value: [
    { type: "text" as const, text: '{"width":1280,"url":"http://localhost:3000"}' },
    {
      type: "file" as const,
      mediaType: "image/png",
      filename: "model-shot.png",
      data: { type: "data" as const, data: PNG },
    },
    {
      type: "file" as const,
      mediaType: "image/jpeg",
      filename: "frame.jpg",
      data: { type: "data" as const, data: JPEG },
    },
  ],
};

describe("sandboxImageResult", () => {
  it.scoped("writes each image into the sandbox and replaces it with its path", () => {
    const fixture = workspaceFixture(true);

    return Effect.gen(function* () {
      const result = yield* sandboxImageResult({
        toolCallId: "call:1/x",
        output: screenshotContent,
      });

      expect(fixture.written).toStrictEqual([
        { path: `${HARNESS_IMAGES_DIRECTORY}/call_1_x-1.png`, content: PNG },
        { path: `${HARNESS_IMAGES_DIRECTORY}/call_1_x-2.jpg`, content: JPEG },
      ]);
      expect(fixture.commands).toStrictEqual([`mkdir -p -- '${HARNESS_IMAGES_DIRECTORY}'`]);
      expect(result).toStrictEqual({
        width: 1280,
        url: "http://localhost:3000",
        images: [
          "/reintersect/sandbox/.reintersect/harness-images/call_1_x-1.png",
          "/reintersect/sandbox/.reintersect/harness-images/call_1_x-2.jpg",
        ],
        note: HARNESS_IMAGES_NOTE,
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("keeps the tool's own fields and note beside the image paths", () => {
    const fixture = workspaceFixture(true);

    return Effect.gen(function* () {
      const result = yield* sandboxImageResult({
        toolCallId: "call-6",
        output: {
          type: "content",
          value: [
            {
              type: "text",
              text: '{"fileName":"deck.pdf","delivery":"text","note":"Images of page 3 follow."}',
            },
            {
              type: "file",
              mediaType: "image/jpeg",
              filename: "deck.pdf page 3.jpg",
              data: { type: "data", data: JPEG },
            },
          ],
        },
      });

      expect(result).toStrictEqual({
        fileName: "deck.pdf",
        delivery: "text",
        images: [`${HARNESS_IMAGES_DIRECTORY}/call-6-1.jpg`],
        note: `Images of page 3 follow. ${HARNESS_IMAGES_NOTE}`,
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("decodes base64 image data and keeps image links as text", () => {
    const fixture = workspaceFixture(true);

    return Effect.gen(function* () {
      const result = yield* sandboxImageResult({
        toolCallId: "call-2",
        output: {
          type: "content",
          value: [
            { type: "text", text: "Custom emoji" },
            { type: "image-data", mediaType: "image/webp", data: "AQID" },
            { type: "image-url", url: "https://example.com/emoji.png" },
          ],
        },
      });

      expect(fixture.written).toStrictEqual([
        { path: `${HARNESS_IMAGES_DIRECTORY}/call-2-1.webp`, content: new Uint8Array([1, 2, 3]) },
      ]);
      expect(result).toStrictEqual({
        result: ["Custom emoji", "https://example.com/emoji.png"],
        images: [`${HARNESS_IMAGES_DIRECTORY}/call-2-1.webp`],
        note: HARNESS_IMAGES_NOTE,
      });
    }).pipe(Effect.provide(fixture.layer));
  });

  it.scoped("keeps the text and says so when the images cannot be written", () => {
    const fixture = workspaceFixture(false);

    return sandboxImageResult({ toolCallId: "call-3", output: screenshotContent }).pipe(
      Effect.tap((result) =>
        Effect.sync(() => {
          expect(fixture.written).toStrictEqual([]);
          expect(result).toStrictEqual({
            width: 1280,
            url: "http://localhost:3000",
            note: HARNESS_IMAGES_UNAVAILABLE_NOTE,
          });
        }),
      ),
      Effect.provide(fixture.layer),
    );
  });

  it.scoped("passes results without images through untouched", () => {
    const fixture = workspaceFixture(true);

    return Effect.gen(function* () {
      const json = yield* sandboxImageResult({
        toolCallId: "call-4",
        output: { type: "json", value: { delivery: "text", text: "Page one" } },
      });
      const failure = yield* sandboxImageResult({
        toolCallId: "call-4",
        output: { type: "error-text", value: '{"error":{"_tag":"AssetNotFoundError"}}' },
      });

      expect(json).toStrictEqual({ delivery: "text", text: "Page one" });
      expect(failure).toStrictEqual({ error: { _tag: "AssetNotFoundError" } });
      expect(fixture.written).toStrictEqual([]);
    }).pipe(Effect.provide(fixture.layer));
  });
});

describe("withSandboxImages", () => {
  const options = { toolCallId: "call-5", messages: [], context: {} as never };

  const screenshot = tool({
    description: "Take a screenshot.",
    inputSchema: jsonSchema<{ fullPage: boolean }>({ type: "object", properties: {} }),
    execute: ({ fullPage }) => Promise.resolve({ width: fullPage ? 1280 : 640 }),
  });

  const failing = tool({
    description: "Always fails.",
    inputSchema: jsonSchema({ type: "object", properties: {} }),
    execute: (): Promise<{ readonly ok: boolean }> =>
      Promise.reject(Object.assign(new Error('{"error":"blocked"}'), { name: "" })),
  });

  it.effect("hands the harness the adapted result of today's handler", () =>
    Effect.gen(function* () {
      const adapted = withSandboxImages({
        tool: screenshot,
        runtime: Runtime.defaultRuntime,
        adapt: ({ toolCallId, input, output }) =>
          Effect.succeed({ toolCallId, fullPage: input.fullPage, width: output.width }),
      });
      const parts = yield* Effect.promise(async () => {
        const collected: Array<unknown> = [];

        for await (const part of executeTool({
          tool: adapted,
          input: { fullPage: true },
          options,
        })) {
          collected.push(part);
        }

        return collected;
      });

      expect(adapted.description).toBe("Take a screenshot.");
      expect(parts).toStrictEqual([
        { type: "final", output: { toolCallId: "call-5", fullPage: true, width: 1280 } },
      ]);
    }),
  );

  it.effect("rejects with the handler's own error so the harness reports it unchanged", () =>
    Effect.gen(function* () {
      const adapted = withSandboxImages({
        tool: failing,
        runtime: Runtime.defaultRuntime,
        adapt: ({ output }) => Effect.succeed(output),
      });
      const error = yield* Effect.promise(() =>
        Promise.resolve(adapted.execute({}, options)).then(
          () => undefined,
          (rejection: unknown) => rejection,
        ),
      );

      expect(String(error)).toBe('{"error":"blocked"}');
    }),
  );
});
