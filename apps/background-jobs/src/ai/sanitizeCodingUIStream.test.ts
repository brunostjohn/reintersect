import type { InferUIMessageChunk } from "ai";
import type { AgentUIMessage } from "#exports/ai/index";
import { Chunk, Effect, Stream } from "effect";
import { describe, expect, it } from "vitest";
import { sanitizeCodingUIStream } from "./sanitizeCodingUIStream";

type UIChunk = InferUIMessageChunk<AgentUIMessage>;

const collect = (chunks: ReadonlyArray<UIChunk>, sensitiveValues: ReadonlyArray<string> = []) =>
  sanitizeCodingUIStream(
    Stream.fromIterable(chunks),
    new Set(["CreateFile", "RunCommand", "RunCode", "PublishFiles"]),
    sensitiveValues,
  )
    .pipe(Stream.runCollect, Effect.runPromise)
    .then(Chunk.toReadonlyArray);

describe("sanitizeCodingUIStream", () => {
  it("suppresses streamed coding inputs and preserves completed repository data", async () => {
    const chunks = await collect([
      { type: "tool-input-start", toolCallId: "create-1", toolName: "CreateFile" },
      {
        type: "tool-input-delta",
        toolCallId: "create-1",
        inputTextDelta: '{"content":"github_pat_1234567890abcdefghijklmnopqrstuvwxyz"}',
      },
      {
        type: "tool-input-available",
        toolCallId: "create-1",
        toolName: "CreateFile",
        input: {
          path: "src/config.ts",
          content: "github_pat_1234567890abcdefghijklmnopqrstuvwxyz",
        },
      },
      {
        type: "tool-output-available",
        toolCallId: "create-1",
        output: { message: "API_KEY=preliminary-secret" },
        preliminary: true,
      },
      {
        type: "tool-output-available",
        toolCallId: "create-1",
        output: { message: "API_KEY=final-secret" },
      },
    ]);

    expect(chunks[1]).toMatchObject({ type: "tool-input-delta", inputTextDelta: "" });
    expect(chunks[2]).toMatchObject({
      type: "tool-input-available",
      input: {
        path: "src/config.ts",
        content: "github_pat_1234567890abcdefghijklmnopqrstuvwxyz",
      },
    });
    expect(chunks[3]).toMatchObject({
      type: "tool-output-available",
      output: { message: "API_KEY=preliminary-secret" },
    });
    expect(chunks[4]).toMatchObject({
      type: "tool-output-available",
      output: { message: "API_KEY=final-secret" },
    });
  });

  it("redacts configured environment values from repository data on the UI stream", async () => {
    const chunks = await collect(
      [
        { type: "tool-input-start", toolCallId: "create-1", toolName: "CreateFile" },
        {
          type: "tool-input-available",
          toolCallId: "create-1",
          toolName: "CreateFile",
          input: { path: ".env", content: "DATABASE_URL=configured-secret-value\nNAME=plain" },
        },
        {
          type: "tool-output-available",
          toolCallId: "create-1",
          output: { message: "wrote configured-secret-value and plain text" },
        },
      ],
      ["configured-secret-value"],
    );

    expect(chunks[1]).toMatchObject({
      input: { path: ".env", content: "DATABASE_URL=[Redacted]\nNAME=plain" },
    });
    expect(chunks[2]).toMatchObject({
      output: { message: "wrote [Redacted] and plain text" },
    });
    expect(JSON.stringify(chunks)).not.toContain("configured-secret-value");
  });

  it("does not alter non-coding tool inputs", async () => {
    const input = { query: "github_pat_1234567890abcdefghijklmnopqrstuvwxyz" };
    const chunks = await collect([
      {
        type: "tool-input-available",
        toolCallId: "search-1",
        toolName: "searchWeb",
        input,
      },
    ]);

    expect(chunks[0]).toMatchObject({ input });
  });

  it("masks every command environment value", async () => {
    const chunks = await collect([
      {
        type: "tool-input-available",
        toolCallId: "command-1",
        toolName: "RunCommand",
        input: { command: "printenv", env: { ORDINARY_VALUE: "still-private" } },
      },
    ]);

    expect(chunks[0]).toMatchObject({
      input: { command: "printenv", env: { ORDINARY_VALUE: "[Redacted]" } },
    });
    expect(JSON.stringify(chunks)).not.toContain("still-private");
  });

  it("aliases command paths while preserving literal paths in repository source", async () => {
    const chunks = await collect([
      {
        type: "tool-input-available",
        toolCallId: "command-1",
        toolName: "RunCommand",
        input: {
          command: "ls /vercel/sandbox/repositories/example",
          cwd: "/vercel/sandbox/repositories/example",
        },
      },
      {
        type: "tool-input-available",
        toolCallId: "create-1",
        toolName: "CreateFile",
        input: { path: "src/path.ts", content: 'export const root = "/vercel/sandbox";' },
      },
    ]);

    expect(chunks[0]).toMatchObject({
      input: {
        command: "ls /reintersect/sandbox/repositories/example",
        cwd: "/reintersect/sandbox/repositories/example",
      },
    });
    expect(chunks[1]).toMatchObject({
      input: { content: 'export const root = "/vercel/sandbox";' },
    });
  });

  it("aliases the sandbox paths every runtime tool accepts", async () => {
    const chunks = await collect([
      {
        type: "tool-input-available",
        toolCallId: "code-1",
        toolName: "RunCode",
        input: {
          language: "python",
          code: "print(1)",
          cwd: "/vercel/sandbox/repositories/example",
        },
      },
      {
        type: "tool-input-available",
        toolCallId: "publish-1",
        toolName: "PublishFiles",
        input: { paths: ["/vercel/sandbox/report.pdf"] },
      },
    ]);

    expect(chunks[0]).toMatchObject({
      input: { cwd: "/reintersect/sandbox/repositories/example" },
    });
    expect(chunks[1]).toMatchObject({ input: { paths: ["/reintersect/sandbox/report.pdf"] } });
  });

  it("masks command environment values when input validation fails", async () => {
    const chunks = await collect([
      {
        type: "tool-input-error",
        toolCallId: "command-1",
        toolName: "RunCommand",
        input: { command: "printenv", env: { TOKEN: "unpatterned-secret" }, invalid: true },
        errorText: "Invalid input",
      },
    ]);

    expect(chunks[0]).toMatchObject({
      input: { env: { TOKEN: "[Redacted]" } },
    });
    expect(JSON.stringify(chunks)).not.toContain("unpatterned-secret");
  });
});
