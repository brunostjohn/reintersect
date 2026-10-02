import type { ToolSet, UIMessage } from "ai";
import type { HarnessStreamPart } from "./harnessStream";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { readUIMessageStream, toUIMessageStream } from "ai";
import { Array, Chunk, Effect, Match, Option, pipe, Ref, Schema, Stream } from "effect";
import { harnessUIStream } from "./harnessStream";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("./__fixtures__", import.meta.url));

const SECRET = "hello-from-workspace";

const FIXTURES = [
  ["claudeTurn", ModelProvider.AnthropicClaudeCode],
  ["claudeActivity", ModelProvider.AnthropicClaudeCode],
  ["claudeQuestion", ModelProvider.AnthropicClaudeCode],
  ["claudeCompaction", ModelProvider.AnthropicClaudeCode],
  ["claudeEnvDirect", ModelProvider.AnthropicClaudeCode],
  ["codexTurn", ModelProvider.OpenAICodex],
  ["codexEnvDirect", ModelProvider.OpenAICodex],
] as const;

type FixtureName = (typeof FIXTURES)[number][0];

type DeltaType = "text-delta" | "reasoning-delta" | "tool-input-delta";

const loadFixture = (name: FixtureName) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const text = yield* fs.readFileString(`${FIXTURES_DIRECTORY}/${name}.ndjson`);

    return pipe(
      text.split("\n"),
      Array.filter((line) => line.length > 0),
      Array.map((line) => Schema.decodeUnknownSync(Schema.parseJson())(line) as HarnessStreamPart),
    );
  }).pipe(Effect.provide(BunContext.layer));

const runPipeline = (name: FixtureName, provider: ModelProvider) =>
  Effect.gen(function* () {
    const fixture = yield* loadFixture(name);
    const raws = yield* Ref.make<ReadonlyArray<unknown>>([]);
    const compactions = yield* Ref.make<ReadonlyArray<unknown>>([]);

    const results = yield* harnessUIStream({
      stream: Stream.fromIterable(fixture),
      provider,
      secrets: [SECRET],
      onRaw: (rawValue) => Ref.update(raws, Array.append(rawValue)),
      onCompaction: (output) => Ref.update(compactions, Array.append(output)),
      onTodos: () => Effect.void,
    }).pipe(Stream.either, Stream.runCollect, Effect.map(Chunk.toArray));

    return {
      fixture,
      parts: Array.getRights(results),
      failures: Array.getLefts(results),
      raws: yield* Ref.get(raws),
      compactions: yield* Ref.get(compactions),
    };
  });

const deltaText = (part: HarnessStreamPart) =>
  Match.value(part).pipe(
    Match.when({ type: "tool-input-delta" }, ({ delta }) => Option.some(delta)),
    Match.when({ type: Match.is("text-delta", "reasoning-delta") }, ({ text }) =>
      Option.some(text),
    ),
    Match.orElse(() => Option.none<string>()),
  );

const streamedText = (parts: ReadonlyArray<HarnessStreamPart>, type: DeltaType) =>
  pipe(
    parts,
    Array.filter((part) => part.type === type),
    Array.filterMap(deltaText),
    Array.join(""),
  );

const withoutCommandInput = (parts: ReadonlyArray<HarnessStreamPart>) => {
  const commandIds = Array.filterMap(parts, (part) =>
    part.type === "tool-input-start" && part.toolName === "bash"
      ? Option.some(part.id)
      : Option.none(),
  );

  return Array.filter(
    parts,
    (part) => !(part.type === "tool-input-delta" && Array.contains(commandIds, part.id)),
  );
};

const isToolPart = (part: HarnessStreamPart, toolName: string) =>
  (part.type === "tool-call" || part.type === "tool-result") && part.toolName === toolName;

const toUIMessage = (parts: ReadonlyArray<HarnessStreamPart>) =>
  Stream.fromAsyncIterable(
    readUIMessageStream<UIMessage>({
      stream: toUIMessageStream<ToolSet, UIMessage>({
        stream: Stream.toReadableStream(Stream.fromIterable(parts)),
        sendReasoning: true,
      }),
      terminateOnError: true,
    }),
    (error) => error,
  ).pipe(Stream.runLast, Effect.map(Option.getOrThrow));

describe("harnessUIStream over captured harness turns", () => {
  Array.forEach(FIXTURES, ([name, provider]) =>
    it.effect(`${name}: routes side channels out and scrubs the forwarded value`, () =>
      Effect.gen(function* () {
        const { fixture, parts, raws, failures } = yield* runPipeline(name, provider);

        const turnErrors = fixture.filter(({ type }) => type === "error").length;

        expect(parts.length).toBeGreaterThan(0);
        expect(failures.length).toBe(name === "claudeCompaction" ? 0 : turnErrors);
        expect(parts.filter(({ type }) => type === "raw")).toStrictEqual([]);
        expect(parts.filter((part) => isToolPart(part, "compaction"))).toStrictEqual([]);
        expect(parts.filter((part) => isToolPart(part, "askUserQuestions"))).toStrictEqual([]);
        expect(JSON.stringify(parts)).not.toContain(SECRET);
        expect(JSON.stringify(raws)).not.toContain(SECRET);
        expect(raws.length).toBe(fixture.filter(({ type }) => type === "raw").length);

        Array.forEach(["text-delta", "reasoning-delta", "tool-input-delta"] as const, (type) =>
          expect(streamedText(parts, type)).toBe(
            streamedText(withoutCommandInput(fixture), type).replaceAll(SECRET, "[Redacted]"),
          ),
        );
      }),
    ),
  );

  it.effect("redacts the forwarded value where the model and the shell echoed it", () =>
    Effect.gen(function* () {
      const claude = yield* runPipeline("claudeEnvDirect", ModelProvider.AnthropicClaudeCode);
      const codex = yield* runPipeline("codexEnvDirect", ModelProvider.OpenAICodex);

      expect(streamedText(claude.parts, "text-delta")).toBe("1. `[Redacted]`\n2. `200`");
      expect(streamedText(codex.parts, "text-delta")).toContain("```text\n[Redacted]\n```");
      expect(JSON.stringify(claude.parts)).toContain('"stdout":"[Redacted]"');
      expect(JSON.stringify(codex.parts)).toContain('"output":"[Redacted]\\n"');
    }),
  );

  it.effect("hands the compaction summary to its channel and ends without the turn error", () =>
    Effect.gen(function* () {
      const { compactions, failures, parts } = yield* runPipeline(
        "claudeCompaction",
        ModelProvider.AnthropicClaudeCode,
      );

      expect(compactions).toMatchObject([{ trigger: "manual" }]);
      expect(failures).toStrictEqual([]);
      expect(parts.map(({ type }) => type)).toStrictEqual(["start", "start-step"]);
    }),
  );

  it.effect("turns the captured question into a pending question card", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPipeline("claudeQuestion", ModelProvider.AnthropicClaudeCode);

      const message = yield* toUIMessage(parts);

      expect(message.parts.find((part) => part.type === "tool-multiChoice")).toMatchObject({
        toolCallId: "toolu_01LVU9gZRpaE6wYTGYE25eFi",
        state: "input-available",
        input: {
          questions: [
            {
              title: "Which greeting file should I create?",
              subtitle: "Greeting",
              replies: [{ reply: "hello.txt" }, { reply: "hi.txt" }, { reply: "hey.txt" }],
            },
          ],
        },
      });
    }),
  );

  it.effect("builds a complete UI message from each turn without stream errors", () =>
    Effect.gen(function* () {
      const claude = yield* runPipeline("claudeTurn", ModelProvider.AnthropicClaudeCode);
      const codex = yield* runPipeline("codexTurn", ModelProvider.OpenAICodex);
      const activity = yield* runPipeline("claudeActivity", ModelProvider.AnthropicClaudeCode);

      const claudeMessage = yield* toUIMessage(claude.parts);
      const codexMessage = yield* toUIMessage(codex.parts);
      const activityMessage = yield* toUIMessage(activity.parts);

      const toolStates = (message: UIMessage) =>
        message.parts.flatMap((part) =>
          "toolCallId" in part && "state" in part ? [[part.type, part.state]] : [],
        );

      expect(toolStates(claudeMessage)).toStrictEqual([
        ["tool-write", "output-available"],
        ["tool-read", "output-available"],
        ["tool-bash", "output-available"],
        ["tool-edit", "output-available"],
        ["tool-ToolSearch", "output-available"],
        ["tool-bash", "output-available"],
      ]);
      expect(toolStates(codexMessage)).toContainEqual(["dynamic-tool", "output-available"]);
      expect(toolStates(codexMessage)).toContainEqual(["tool-apply_patch", "output-available"]);
      expect(toolStates(activityMessage)).toContainEqual(["tool-Agent", "output-available"]);
    }),
  );
});
