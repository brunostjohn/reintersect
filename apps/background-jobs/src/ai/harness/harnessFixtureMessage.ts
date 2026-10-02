import type { ToolSet, UIMessage } from "ai";
import type { HarnessStreamPart } from "./harnessStream";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { ModelProvider } from "@reintersect/database";
import { readUIMessageStream, toUIMessageStream } from "ai";
import { Array, Chunk, Effect, pipe, Record, Schema, Stream } from "effect";
import { harnessUIStream } from "./harnessStream";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("./__fixtures__", import.meta.url));

const FIXTURE_PROVIDERS = {
  claudeTurn: ModelProvider.AnthropicClaudeCode,
  claudeActivity: ModelProvider.AnthropicClaudeCode,
  claudeQuestion: ModelProvider.AnthropicClaudeCode,
  codexTurn: ModelProvider.OpenAICodex,
} as const;

export type HarnessFixtureName = keyof typeof FIXTURE_PROVIDERS;

export const HARNESS_FIXTURE_NAMES = Record.keys(FIXTURE_PROVIDERS);

export const harnessFixtureMessage = Effect.fn("test.harnessFixtureMessage")(function* (
  name: HarnessFixtureName,
) {
  const fs = yield* FileSystem.FileSystem;

  const text = yield* fs.readFileString(`${FIXTURES_DIRECTORY}/${name}.ndjson`);
  const fixture = pipe(
    text.split("\n"),
    Array.filter((line) => line.length > 0),
    Array.map((line) => Schema.decodeUnknownSync(Schema.parseJson())(line) as HarnessStreamPart),
  );
  const parts = yield* harnessUIStream({
    stream: Stream.fromIterable(fixture),
    provider: FIXTURE_PROVIDERS[name],
    secrets: [],
    onRaw: () => Effect.void,
    onCompaction: () => Effect.void,
    onTodos: () => Effect.void,
  }).pipe(Stream.runCollect, Effect.map(Chunk.toArray));

  const message = yield* Stream.fromAsyncIterable(
    readUIMessageStream<UIMessage>({
      stream: toUIMessageStream<ToolSet, UIMessage>({
        stream: Stream.toReadableStream(Stream.fromIterable(parts)),
        sendReasoning: true,
      }),
      terminateOnError: true,
    }),
    (error) => error,
  ).pipe(Stream.runLast);

  return yield* message;
}, Effect.provide(BunContext.layer));
