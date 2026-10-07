import type { HarnessStreamPart } from "./harnessStream";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Array, Chunk, Effect, Option, pipe, Ref, Stream } from "effect";
import { omitHarnessInlineMedia } from "./harnessInlineMedia";
import { harnessUIStream } from "./harnessStream";

const IMAGE = "A".repeat(200_000);

const IMAGE_BYTES = 150_000;

const FOUR_BYTES = "QUJDRA==";

const SECRET = "hello-from-workspace";

const omitted = (mediaType: string, bytes: number) => ({ omitted: true, mediaType, bytes });

const toolResult = (output: unknown): HarnessStreamPart => ({
  type: "tool-result",
  toolCallId: "toolu_1",
  toolName: "read",
  input: { file_path: "/reintersect/sandbox/chart.png" },
  output,
  providerExecuted: true,
});

const codexViewImage = (output: unknown): HarnessStreamPart => ({
  type: "tool-result",
  toolCallId: "call_view_1",
  toolName: "view_image",
  input: { path: "/reintersect/sandbox/chart.png" },
  output,
  providerExecuted: true,
});

const bashResult = (stdout: string, isImage: boolean): HarnessStreamPart => ({
  type: "tool-result",
  toolCallId: "toolu_bash",
  toolName: "bash",
  input: { command: "cat chart.png | base64" },
  output: { stdout, stderr: "", interrupted: false, isImage },
  providerExecuted: true,
});

const omit = (parts: ReadonlyArray<HarnessStreamPart>) =>
  pipe(
    Stream.fromIterable(parts),
    omitHarnessInlineMedia,
    Stream.runCollect,
    Effect.map(Chunk.toArray),
  );

const outputOf = (part: HarnessStreamPart | undefined) =>
  part?.type === "tool-result" ? part.output : undefined;

describe("omitHarnessInlineMedia", () => {
  it.effect("shrinks a Claude image read to its media type and size and keeps the metadata", () =>
    Effect.gen(function* () {
      const dimensions = {
        originalWidth: 1200,
        originalHeight: 800,
        displayWidth: 1200,
        displayHeight: 800,
      };
      const read = toolResult({
        type: "image",
        file: { base64: IMAGE, type: "image/png", originalSize: 412_345, dimensions },
      });

      const [part] = yield* omit([read]);

      expect(JSON.stringify(read).length).toBeGreaterThan(IMAGE.length);
      expect(JSON.stringify(part).length).toBeLessThan(500);
      expect(part).toStrictEqual({
        ...read,
        output: {
          type: "image",
          file: {
            base64: omitted("image/png", IMAGE_BYTES),
            type: "image/png",
            originalSize: 412_345,
            dimensions,
          },
        },
      });
    }),
  );

  it.effect("names a PDF read's media type from the read kind and counts padded bytes", () =>
    Effect.gen(function* () {
      const [part] = yield* omit([
        toolResult({
          type: "pdf",
          file: { filePath: "/reintersect/sandbox/spec.pdf", base64: FOUR_BYTES, originalSize: 4 },
        }),
      ]);

      expect(outputOf(part)).toStrictEqual({
        type: "pdf",
        file: {
          filePath: "/reintersect/sandbox/spec.pdf",
          base64: omitted("application/pdf", 4),
          originalSize: 4,
        },
      });
    }),
  );

  it.effect("omits typed image blocks in content arrays and keeps their text", () =>
    Effect.gen(function* () {
      const [part] = yield* omit([
        toolResult([
          { type: "text", text: "Captured the page" },
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: IMAGE } },
          { type: "image", data: FOUR_BYTES, mimeType: "image/webp" },
          {
            type: "resource",
            resource: { uri: "file:///a.wav", mimeType: "audio/wav", blob: IMAGE },
          },
        ]),
      ]);

      expect(outputOf(part)).toStrictEqual([
        { type: "text", text: "Captured the page" },
        {
          type: "image",
          source: {
            type: "base64",
            media_type: "image/jpeg",
            data: omitted("image/jpeg", IMAGE_BYTES),
          },
        },
        { type: "image", data: omitted("image/webp", 4), mimeType: "image/webp" },
        {
          type: "resource",
          resource: {
            uri: "file:///a.wav",
            mimeType: "audio/wav",
            blob: omitted("audio/wav", IMAGE_BYTES),
          },
        },
      ]);
    }),
  );

  it.effect("omits the image a subagent read from the raw message its transcript stores", () =>
    Effect.gen(function* () {
      const [part] = yield* omit([
        {
          type: "raw",
          rawValue: {
            type: "user",
            parent_tool_use_id: "toolu_agent",
            message: {
              content: [
                {
                  type: "tool_result",
                  tool_use_id: "toolu_2",
                  content: [
                    {
                      type: "image",
                      source: { type: "base64", media_type: "image/png", data: IMAGE },
                    },
                  ],
                },
              ],
            },
            tool_use_result: { type: "image", file: { base64: IMAGE, type: "image/png" } },
          },
        },
      ]);

      expect(JSON.stringify(part)).not.toContain(IMAGE.slice(0, 64));
      expect(part).toMatchObject({
        rawValue: {
          message: {
            content: [{ content: [{ source: { data: omitted("image/png", IMAGE_BYTES) } }] }],
          },
          tool_use_result: { file: { base64: omitted("image/png", IMAGE_BYTES) } },
        },
      });
    }),
  );

  it.effect("omits the data URL a Codex view_image function call output carries", () =>
    Effect.gen(function* () {
      const [part] = yield* omit([
        codexViewImage([{ type: "input_image", image_url: `data:image/png;base64,${IMAGE}` }]),
      ]);

      expect(JSON.stringify(part)).not.toContain(IMAGE.slice(0, 64));
      expect(outputOf(part)).toStrictEqual([
        { type: "input_image", image_url: omitted("image/png", IMAGE_BYTES) },
      ]);
    }),
  );

  it.effect("omits a whole data URL wherever it sits, parameters and all", () =>
    Effect.gen(function* () {
      const [whole, nested] = yield* omit([
        codexViewImage(`data:image/webp;base64,${FOUR_BYTES}`),
        toolResult({ preview: { src: `data:image/svg+xml;charset=utf-8;base64,${FOUR_BYTES}` } }),
      ]);

      expect(outputOf(whole)).toStrictEqual(omitted("image/webp", 4));
      expect(outputOf(nested)).toStrictEqual({ preview: { src: omitted("image/svg+xml", 4) } });
    }),
  );

  it.effect("omits the image a Claude Bash command printed as its stdout", () =>
    Effect.gen(function* () {
      const [dataUrl, bare] = yield* omit([
        bashResult(`data:image/jpeg;base64,${IMAGE}\n`, true),
        bashResult(FOUR_BYTES, true),
      ]);

      expect(outputOf(dataUrl)).toStrictEqual({
        stdout: omitted("image/jpeg", IMAGE_BYTES),
        stderr: "",
        interrupted: false,
        isImage: true,
      });
      expect(outputOf(bare)).toStrictEqual({
        stdout: omitted("application/octet-stream", 4),
        stderr: "",
        interrupted: false,
        isImage: true,
      });
    }),
  );

  it.effect("leaves a data URL inside longer text and plain command output alone", () =>
    Effect.gen(function* () {
      const parts: ReadonlyArray<HarnessStreamPart> = [
        bashResult(FOUR_BYTES, false),
        bashResult(`<img src="data:image/png;base64,${FOUR_BYTES}">`, false),
        codexViewImage([{ type: "input_text", text: `See data:image/png;base64,${FOUR_BYTES}` }]),
        codexViewImage("data:text/plain,hello"),
      ];

      expect(yield* omit(parts)).toStrictEqual(parts);
    }),
  );

  it.effect("leaves text, untyped data, non-base64 values, calls and errors alone", () =>
    Effect.gen(function* () {
      const parts: ReadonlyArray<HarnessStreamPart> = [
        toolResult({
          type: "text",
          file: { filePath: "/reintersect/sandbox/a.txt", content: FOUR_BYTES, numLines: 1 },
        }),
        toolResult({ data: IMAGE, base64: "not base64!", note: { type: "image/png" } }),
        {
          type: "tool-call",
          toolCallId: "toolu_3",
          toolName: "DesignSync",
          input: { files: [{ path: "a.png", data: FOUR_BYTES, mimeType: "image/png" }] },
          providerExecuted: true,
        },
        toolResult(new Error("could not read")),
        { type: "text-delta", id: "t1", text: FOUR_BYTES },
      ];

      expect(yield* omit(parts)).toStrictEqual(parts);
    }),
  );
});

describe("harnessUIStream with inline media", () => {
  it.effect("omits the image and still redacts secrets around it", () =>
    Effect.gen(function* () {
      const raws = yield* Ref.make<ReadonlyArray<unknown>>([]);

      const parts = yield* harnessUIStream({
        stream: Stream.fromIterable<HarnessStreamPart>([
          toolResult({
            type: "pdf",
            file: { filePath: `/reintersect/${SECRET}.pdf`, base64: IMAGE, originalSize: 1 },
          }),
          {
            type: "raw",
            rawValue: {
              tool_use_result: { type: "image", file: { base64: IMAGE, type: "image/gif" } },
            },
          },
          { type: "text-delta", id: "t1", text: "saved to hello-from-" },
          { type: "text-delta", id: "t1", text: "workspace.pdf" },
          { type: "text-end", id: "t1" },
        ]),
        provider: ModelProvider.AnthropicClaudeCode,
        secrets: [SECRET],
        onRaw: (rawValue) => Ref.update(raws, Array.append(rawValue)),
        onCompaction: () => Effect.void,
        onTodos: () => Effect.void,
      }).pipe(Stream.runCollect, Effect.map(Chunk.toArray));

      const text = pipe(
        parts,
        Array.filterMap((part) =>
          part.type === "text-delta" ? Option.some(part.text) : Option.none(),
        ),
        Array.join(""),
      );

      expect(outputOf(parts[0])).toStrictEqual({
        type: "pdf",
        file: {
          filePath: "/reintersect/[Redacted].pdf",
          base64: omitted("application/pdf", IMAGE_BYTES),
          originalSize: 1,
        },
      });
      expect(yield* Ref.get(raws)).toStrictEqual([
        {
          tool_use_result: {
            type: "image",
            file: { base64: omitted("image/gif", IMAGE_BYTES), type: "image/gif" },
          },
        },
      ]);
      expect(text).toBe("saved to [Redacted].pdf");
      expect(JSON.stringify(parts)).not.toContain(SECRET);
    }),
  );
});
