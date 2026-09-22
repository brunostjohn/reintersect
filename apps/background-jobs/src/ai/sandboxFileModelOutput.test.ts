import { describe, expect, it } from "@effect/vitest";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingWorkspace } from "#services/codingWorkspace";
import { sandboxFileModelOutput } from "./sandboxFileModelOutput";

const fixture = (size: string) => {
  const reads: Array<string> = [];
  const layer = Layer.succeed(CodingWorkspace, {
    filePath: ({ path }: { readonly path: string }) =>
      Effect.succeed({
        absolute: path,
        display: path,
        sandbox: {
          executeCommand: () => Effect.succeed({ exitCode: 0, stdout: size }),
          readBinaryFile: ({ path: read }: { readonly path: string }) =>
            Effect.sync(() => {
              reads.push(read);

              return new Uint8Array([1, 2, 3]);
            }),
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

  return { layer, reads };
};

const base = {
  path: "/reintersect/sandbox/.reintersect/browser/screenshots/model-shot.png",
  filename: "model-shot.png",
  json: { width: 1280 },
};

describe("sandboxFileModelOutput", () => {
  it.scoped("returns the JSON with a native file part when the model accepts the modality", () => {
    const test = fixture("3");

    return Effect.gen(function* () {
      const result = yield* sandboxFileModelOutput({
        ...base,
        mediaType: "image/png",
        inputModalities: ["text", "image"],
      });

      expect(result).toStrictEqual({
        type: "content",
        value: [
          { type: "text", text: '{"width":1280}' },
          {
            type: "file",
            mediaType: "image/png",
            filename: "model-shot.png",
            data: { type: "data", data: new Uint8Array([1, 2, 3]) },
          },
        ],
      });
      expect(test.reads).toStrictEqual([base.path]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("keeps plain JSON for unsupported modalities and non-media files", () => {
    const test = fixture("3");

    return Effect.gen(function* () {
      const pdf = yield* sandboxFileModelOutput({
        ...base,
        mediaType: "application/pdf",
        inputModalities: ["image"],
      });
      const text = yield* sandboxFileModelOutput({
        ...base,
        mediaType: "text/plain",
        inputModalities: ["image", "pdf"],
      });

      expect(pdf).toStrictEqual({ type: "json", value: base.json });
      expect(text).toStrictEqual({ type: "json", value: base.json });
      expect(test.reads).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });

  it.scoped("reports files over the native limit as error text without reading them", () => {
    const test = fixture(String(21 * 1024 * 1024));

    return Effect.gen(function* () {
      const result = yield* sandboxFileModelOutput({
        ...base,
        mediaType: "image/png",
        inputModalities: ["image"],
      });

      expect(result.type).toBe("error-text");
      expect(JSON.stringify(result)).toContain("OUTPUT_LIMIT_EXCEEDED");
      expect(test.reads).toStrictEqual([]);
    }).pipe(Effect.provide(test.layer));
  });
});
