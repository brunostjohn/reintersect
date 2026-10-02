import type {
  HarnessV1PromptControl,
  HarnessV1ResumeSessionState,
  HarnessV1Session,
  HarnessV1StreamPart,
} from "@ai-sdk/harness";
import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { TextStreamPart, ToolSet } from "ai";
import { HarnessCapabilityUnsupportedError } from "@ai-sdk/harness";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { HarnessAgent } from "@reintersect/effect/ai";
import { classifyHarnessFailure, HarnessAdapters } from "@reintersect/effect/ai/harness";
import { SYSTEM_METADATA_CLOSE_TAG, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import {
  Array,
  Chunk,
  Duration,
  Effect,
  Either,
  Fiber,
  Match,
  Option,
  pipe,
  Redacted,
  Schema,
  Stream,
  TestClock,
} from "effect";
import { multiChoice } from "#ai/clientTools/multiChoice.client";
import { FixtureHarnessAdaptersLive } from "./fixtureHarness";
import { FIXTURE_HARNESS_CREDENTIAL, fixtureHarnessSandboxSession } from "./fixtureHarnessSandbox";

interface TurnOptions {
  readonly session: HarnessV1Session;
  readonly prompt: string;
  readonly abortSignal?: AbortSignal;
}

interface AgentTurnOptions {
  readonly kind: HarnessKind;
  readonly prompt: string;
}

interface StartOptions {
  readonly kind: HarnessKind;
  readonly resumeFrom?: HarnessV1ResumeSessionState;
}

class Rejected extends Schema.TaggedError<Rejected>()("Rejected", { reason: Schema.Unknown }) {}

const RawLabel = Schema.Struct({ type: Schema.String, subtype: Schema.optional(Schema.String) });

const claudeTool = (name: string) => [
  "tool-input-start",
  "tool-input-delta",
  `tool-call:${name}`,
  "tool-input-end",
  "raw:stream_event",
  `tool-result:${name}`,
  "finish-step",
];

const REASONING = ["reasoning-start", "reasoning-delta", "reasoning-end"];

const TEXT = ["text-start", "text-delta", "text-end"];

const label = (part: HarnessV1StreamPart) =>
  Match.value(part).pipe(
    Match.when({ type: "tool-call" }, ({ toolName }) => `tool-call:${toolName}`),
    Match.when({ type: "tool-result" }, ({ toolName }) => `tool-result:${toolName}`),
    Match.when({ type: "raw" }, ({ rawValue }) =>
      pipe(
        Schema.decodeUnknownOption(RawLabel)(rawValue),
        Option.match({
          onNone: () => "raw",
          onSome: ({ type, subtype }) => `raw:${subtype ?? type}`,
        }),
      ),
    ),
    Match.orElse(({ type }) => type),
  );

const signature = (parts: ReadonlyArray<HarnessV1StreamPart>) =>
  Array.dedupeAdjacent(Array.map(parts, label));

const text = (parts: ReadonlyArray<HarnessV1StreamPart>) =>
  pipe(
    parts,
    Array.filterMap((part) =>
      part.type === "text-delta" ? Option.some(part.delta) : Option.none(),
    ),
    Array.join(""),
  );

const partsOf = <T extends HarnessV1StreamPart["type"]>(
  parts: ReadonlyArray<HarnessV1StreamPart>,
  type: T,
) =>
  Array.filter(
    parts,
    (part): part is Extract<HarnessV1StreamPart, { type: T }> => part.type === type,
  );

const build = (kind: HarnessKind) =>
  Effect.gen(function* () {
    const adapters = yield* HarnessAdapters;

    return yield* adapters.build({
      kind,
      accessToken: FIXTURE_HARNESS_CREDENTIAL,
      accountId: Option.none(),
      port: 3198,
      startupTimeout: Duration.seconds(30),
    });
  }).pipe(Effect.provide(FixtureHarnessAdaptersLive));

const start = ({ kind, resumeFrom }: StartOptions) =>
  Effect.gen(function* () {
    const { harness, headers } = yield* build(kind);
    const sandbox = yield* fixtureHarnessSandboxSession();

    const session = yield* Effect.promise(() =>
      harness.doStart({
        sessionId: "session-1",
        resumeFrom,
        sandboxSession: sandbox.session,
        sessionWorkDir: "/reintersect/sandbox",
      }),
    );

    return { harness, headers, sandbox, session };
  });

const startTurn = ({ session, prompt, abortSignal }: TurnOptions) =>
  Effect.gen(function* () {
    const parts: Array<HarnessV1StreamPart> = [];

    const control = yield* Effect.promise(() =>
      session.doPromptTurn({
        prompt,
        model: "claude-opus-5-5",
        skills: [],
        tools: [],
        abortSignal,
        emit: (part) => parts.push(part),
      }),
    );

    return { parts, control };
  });

const rejection = (promise: () => PromiseLike<void>) =>
  Effect.tryPromise({ try: promise, catch: (reason) => new Rejected({ reason }) });

const settle = (control: HarnessV1PromptControl, elapsed: Duration.DurationInput) =>
  Effect.gen(function* () {
    const done = yield* Effect.fork(Effect.either(rejection(() => control.done)));

    yield* TestClock.adjust(elapsed);

    return yield* Fiber.join(done);
  });

const runTurn = (options: TurnOptions) =>
  Effect.gen(function* () {
    const { parts, control } = yield* startTurn(options);
    const outcome = yield* settle(control, Duration.minutes(10));

    return { parts, outcome };
  });

const runPrompt = (kind: HarnessKind, prompt: string) =>
  Effect.gen(function* () {
    const { session } = yield* start({ kind });

    return yield* runTurn({ session, prompt });
  });

const agentTurn = ({ kind, prompt }: AgentTurnOptions) =>
  Effect.gen(function* () {
    const { harness } = yield* build(kind);
    const sandbox = yield* fixtureHarnessSandboxSession();
    const agent = new HarnessAgent({ harness, tools: { multiChoice } });

    const session = yield* agent.createSession({
      sessionId: "session-1",
      sandboxSession: sandbox.session,
    });
    const turn = yield* Effect.fork(
      Effect.scoped(
        Effect.gen(function* () {
          const result = yield* agent.stream({ session, prompt });
          const parts = yield* Stream.runCollect(result.fullStream);

          return { parts: Chunk.toReadonlyArray(parts), unfinished: session.hasUnfinishedTurn() };
        }),
      ),
    );

    yield* TestClock.adjust(Duration.minutes(10));

    return yield* Fiber.join(turn);
  });

const toolCalls = (parts: ReadonlyArray<TextStreamPart<ToolSet>>) =>
  Array.filter(
    parts,
    (part): part is Extract<TextStreamPart<ToolSet>, { type: "tool-call" }> =>
      part.type === "tool-call",
  );

describe("fixture harness adapters", () => {
  it.effect("builds the fixture harness for each kind with no headers", () =>
    Effect.gen(function* () {
      const claude = yield* build("claudeCode");
      const codex = yield* build("codex");

      expect(claude.harness.harnessId).toBe("claude-code");
      expect(claude.headers).toEqual({});
      expect(Object.keys(claude.harness.builtinTools)).toEqual(
        expect.arrayContaining(["read", "write", "edit", "bash", "webSearch", "askUserQuestions"]),
      );
      expect(claude.harness.getBootstrap).toBeUndefined();
      expect(codex.harness.harnessId).toBe("codex");
      expect(codex.headers).toEqual({});
      expect(Object.keys(codex.harness.builtinTools)).toEqual(
        expect.arrayContaining(["bash", "webSearch", "apply_patch"]),
      );
    }),
  );

  it.effect("installs one credential rule carrying the access token when a session starts", () =>
    Effect.gen(function* () {
      const claude = yield* start({ kind: "claudeCode" });
      const codex = yield* start({ kind: "codex" });

      const [claudeRule] = yield* claude.sandbox.installedTransformations;
      const [codexRule] = yield* codex.sandbox.installedTransformations;

      expect(yield* claude.sandbox.installedTransformations).toHaveLength(1);
      expect(claudeRule?.match.host).toBe("api.anthropic.com");
      expect(claudeRule?.transform.headers).toEqual({
        Authorization: `Bearer ${Redacted.value(FIXTURE_HARNESS_CREDENTIAL)}`,
      });
      expect(codexRule?.match).toMatchObject({
        host: "chatgpt.com",
        path: { startsWith: "/backend-api/codex" },
      });
    }),
  );
});

describe("Claude Code fixture scenarios", () => {
  it.effect("echoes the prompt and ignores keywords inside system metadata", () =>
    Effect.gen(function* () {
      const { parts, outcome } = yield* runPrompt(
        "claudeCode",
        `${SYSTEM_METADATA_OPEN_TAG}\nRun a subagent in the background.\n${SYSTEM_METADATA_CLOSE_TAG}\n\nHello there`,
      );

      expect(signature(parts)).toEqual([
        "stream-start",
        ...REASONING,
        ...TEXT,
        "raw:stream_event",
        "finish-step",
        "finish",
      ]);
      expect(parts[0]).toEqual({ type: "stream-start", modelId: "claude-opus-5-5" });
      expect(text(parts)).toBe("You said:\n\n> Hello there");
      expect(Either.isRight(outcome)).toBe(true);
    }),
  );

  it.effect("writes, reads, runs and edits with the captured Claude shapes", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPrompt("claudeCode", "Please edit files");

      expect(signature(parts)).toEqual([
        "stream-start",
        ...claudeTool("write"),
        ...REASONING,
        ...claudeTool("read"),
        ...claudeTool("bash"),
        ...claudeTool("edit"),
        ...TEXT,
        "raw:stream_event",
        "finish-step",
        "finish",
      ]);
      expect(partsOf(parts, "tool-call")[0]).toMatchObject({
        toolName: "write",
        nativeName: "Write",
        input: JSON.stringify({ file_path: "notes.md", content: "alpha\n" }),
        providerExecuted: true,
      });
      expect(partsOf(parts, "tool-result")[3]?.result).toMatchObject({
        structuredPatch: [{ lines: ["-alpha", "+beta"] }],
      });
    }),
  );

  it.effect("searches the web", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPrompt("claudeCode", "Do a web search for me");

      expect(signature(parts)).toEqual([
        "stream-start",
        ...claudeTool("webSearch"),
        ...TEXT,
        "raw:stream_event",
        "finish-step",
        "finish",
      ]);
    }),
  );

  it.effect("asks a question and waits, like a real turn, until the turn is aborted", () => {
    const abort = new AbortController();

    return Effect.gen(function* () {
      const { session } = yield* start({ kind: "claudeCode" });

      const { parts, control } = yield* startTurn({
        session,
        prompt: "Ask me which environment to use",
        abortSignal: abort.signal,
      });
      const done = yield* Effect.fork(Effect.flip(rejection(() => control.done)));

      yield* TestClock.adjust(Duration.minutes(10));

      expect(signature(parts)).toEqual(["stream-start", "tool-call:askUserQuestions"]);
      expect(partsOf(parts, "tool-call")[0]).toMatchObject({
        nativeName: "AskUserQuestion",
        providerExecuted: false,
      });

      abort.abort();

      expect(String((yield* Fiber.join(done)).reason)).toContain("AbortError");
      expect(signature(parts)).toEqual(["stream-start", "tool-call:askUserQuestions"]);
    });
  });

  it.effect("runs a subagent with nested messages and task events", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPrompt("claudeCode", "Start a subagent to count files");

      expect(signature(parts)).toEqual([
        "stream-start",
        "tool-call:Agent",
        "raw:background_tasks_changed",
        "raw:task_started",
        "tool-result:Agent",
        "finish-step",
        "raw:assistant",
        "raw:task_progress",
        "raw:user",
        "raw:assistant",
        "raw:background_tasks_changed",
        "raw:task_updated",
        "raw:task_notification",
        ...TEXT,
        "raw:stream_event",
        "finish-step",
        "finish",
      ]);

      const [agentCall] = partsOf(parts, "tool-call");
      const nested = Array.filter(partsOf(parts, "raw"), ({ rawValue }) =>
        Schema.is(Schema.Struct({ parent_tool_use_id: Schema.String }))(rawValue),
      );

      expect(nested).toHaveLength(3);
      expect(nested[0]?.rawValue).toMatchObject({ parent_tool_use_id: agentCall?.toolCallId });
    }),
  );

  it.effect("starts a background command that is still running at turn end", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPrompt("claudeCode", "Run the tick loop in the background");

      expect(signature(parts)).toEqual([
        "stream-start",
        "tool-call:bash",
        "raw:background_tasks_changed",
        "raw:task_started",
        "tool-result:bash",
        "finish-step",
        "tool-call:read",
        "raw:stream_event",
        "tool-result:read",
        "finish-step",
        ...TEXT,
        "raw:stream_event",
        "finish-step",
        "finish",
      ]);
      expect(partsOf(parts, "tool-result")[0]?.result).toMatchObject({
        backgroundTaskId: "bfixture1",
      });
    }),
  );

  it.effect("ends a /compact turn with the compaction pair and no closing step", () =>
    Effect.gen(function* () {
      const { parts, outcome } = yield* runPrompt("claudeCode", "/compact");

      expect(signature(parts)).toEqual(["stream-start", "compaction", "finish"]);
      expect(partsOf(parts, "compaction")[0]).toMatchObject({ trigger: "manual" });
      expect(Either.isRight(outcome)).toBe(true);
    }),
  );

  it.effect("fails with an HTTP 401 error part and rejects the turn", () =>
    Effect.gen(function* () {
      const { parts, outcome } = yield* runPrompt("claudeCode", "Pretend you are unauthorized");

      expect(signature(parts)).toEqual(["stream-start", "error"]);
      expect(partsOf(parts, "error")[0]?.error).toBe("HTTP 401: authentication_failed");
      expect(Either.getLeft(outcome).pipe(Option.map(({ reason }) => reason))).toEqual(
        Option.some("HTTP 401: authentication_failed"),
      );
      expect(
        classifyHarnessFailure({
          error: partsOf(parts, "error")[0]?.error,
          provider: ModelProvider.AnthropicClaudeCode,
        })._tag,
      ).toBe("AIProviderCredentialsRejectedCause");
    }),
  );

  it.effect("holds the long step until it is aborted", () => {
    const abort = new AbortController();

    return Effect.gen(function* () {
      const { session } = yield* start({ kind: "claudeCode" });

      const { parts, control } = yield* startTurn({
        session,
        prompt: "Run the long task",
        abortSignal: abort.signal,
      });
      const done = yield* Effect.fork(Effect.flip(rejection(() => control.done)));

      yield* TestClock.adjust(Duration.minutes(1));
      abort.abort();

      expect(String((yield* Fiber.join(done)).reason)).toContain("AbortError");

      yield* TestClock.adjust(Duration.minutes(10));

      expect(signature(parts)).toEqual([
        "stream-start",
        ...REASONING,
        "tool-input-start",
        "tool-input-delta",
        "tool-call:bash",
        "tool-input-end",
        "raw:stream_event",
      ]);
    });
  });

  it.effect("puts steered text into the next text block", () =>
    Effect.gen(function* () {
      const { session } = yield* start({ kind: "claudeCode" });
      const { parts, control } = yield* startTurn({ session, prompt: "Run the long task" });

      yield* TestClock.adjust(Duration.seconds(5));
      yield* Effect.promise(() => Promise.resolve(control.submitUserMessage?.("use staging")));

      const outcome = yield* settle(control, Duration.seconds(5));

      expect(Either.isRight(outcome)).toBe(true);
      expect(partsOf(parts, "tool-result")).toHaveLength(1);
      expect(text(parts)).toBe("Got your note: use staging\n\nThe long task finished.");
    }),
  );

  it.effect("emits a compaction requested mid-turn before the next text", () =>
    Effect.gen(function* () {
      const { session } = yield* start({ kind: "claudeCode" });
      const { parts, control } = yield* startTurn({ session, prompt: "Run the long task" });

      yield* TestClock.adjust(Duration.seconds(5));
      yield* Effect.promise(() => Promise.resolve(session.doCompact()));
      yield* settle(control, Duration.minutes(10));

      expect(signature(parts).slice(-7)).toEqual([
        "compaction",
        ...TEXT,
        "raw:stream_event",
        "finish-step",
        "finish",
      ]);
    }),
  );
});

describe("Codex fixture scenarios", () => {
  it.effect("echoes the prompt", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPrompt("codex", "Hello there");

      expect(signature(parts)).toEqual([
        "stream-start",
        ...REASONING,
        ...TEXT,
        "finish-step",
        "finish",
      ]);
      expect(text(parts)).toBe("You said:\n\n> Hello there");
    }),
  );

  it.effect("patches and runs commands with the captured Codex shapes", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPrompt("codex", "Please edit files");

      expect(signature(parts)).toEqual([
        "stream-start",
        ...REASONING,
        "tool-call:apply_patch",
        "file-change",
        "tool-result:apply_patch",
        "finish-step",
        "tool-call:bash",
        "tool-result:bash",
        "finish-step",
        "tool-call:apply_patch",
        "file-change",
        "tool-result:apply_patch",
        "finish-step",
        "tool-call:bash",
        "tool-result:bash",
        "finish-step",
        ...TEXT,
        "finish-step",
        "finish",
      ]);
      expect(JSON.parse(partsOf(parts, "tool-call")[0]?.input ?? "")).toContain("*** Add File");
      expect(partsOf(parts, "file-change")).toEqual([
        { type: "file-change", event: "create", path: "notes.md" },
        { type: "file-change", event: "modify", path: "notes.md" },
      ]);
    }),
  );

  it.effect("searches the web", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPrompt("codex", "Do a web search for me");

      expect(signature(parts)).toEqual([
        "stream-start",
        ...REASONING,
        "tool-call:webSearch",
        "tool-result:webSearch",
        "finish-step",
        ...TEXT,
        "finish-step",
        "finish",
      ]);
    }),
  );

  it.effect("plans, explores with command actions and finishes the plan", () =>
    Effect.gen(function* () {
      const { parts } = yield* runPrompt("codex", "Make a plan and read the parser");

      const calls = partsOf(parts, "tool-call");

      expect(signature(parts)).toEqual([
        "stream-start",
        ...REASONING,
        "tool-call:update_plan",
        "tool-result:update_plan",
        "finish-step",
        "tool-call:bash",
        "tool-result:bash",
        "finish-step",
        "tool-call:bash",
        "tool-result:bash",
        "finish-step",
        "tool-call:update_plan",
        "tool-result:update_plan",
        "finish-step",
        ...TEXT,
        "finish-step",
        "finish",
      ]);
      expect(JSON.parse(calls[0]?.input ?? "")).toEqual({
        explanation: "Reading before changing anything.",
        plan: [
          { step: "Read the parser", status: "in_progress" },
          { step: "Find where tokens are defined", status: "pending" },
          { step: "Summarize the findings", status: "pending" },
        ],
      });
      expect(JSON.parse(calls[2]?.input ?? "").commandActions).toEqual([
        { type: "search", command: 'rg -n "type Token" src', query: "type Token", path: "src" },
        { type: "listFiles", command: "ls src", path: "src" },
      ]);
    }),
  );

  it.effect("asks through the multiChoice host tool and waits for the answer", () =>
    Effect.gen(function* () {
      const { session } = yield* start({ kind: "codex" });
      const { parts, control } = yield* startTurn({ session, prompt: "Ask me before deploying" });

      yield* TestClock.adjust(Duration.minutes(10));

      expect(signature(parts)).toEqual(["stream-start", ...REASONING, "tool-call:multiChoice"]);
      expect(partsOf(parts, "tool-call")[0]).toMatchObject({ providerExecuted: false });

      yield* Effect.promise(() =>
        Promise.resolve(control.submitToolResult({ toolCallId: "call_fixture_1_1", output: {} })),
      );

      const outcome = yield* settle(control, Duration.minutes(1));

      expect(Either.isRight(outcome)).toBe(true);
      expect(signature(parts).slice(4)).toEqual([
        "tool-call:multiChoice",
        "tool-result:multiChoice",
        "finish-step",
        ...TEXT,
        "finish-step",
        "finish",
      ]);
    }),
  );

  it.effect("fails with an HTTP 401 error part", () =>
    Effect.gen(function* () {
      const { parts, outcome } = yield* runPrompt("codex", "Pretend you are unauthorized");

      expect(signature(parts)).toEqual(["stream-start", "error"]);
      expect(Either.isLeft(outcome)).toBe(true);
      expect(
        classifyHarnessFailure({
          error: partsOf(parts, "error")[0]?.error,
          provider: ModelProvider.OpenAICodex,
        })._tag,
      ).toBe("AIProviderCredentialsRejectedCause");
    }),
  );

  it.effect("falls back to the echo for Claude-only scenarios and refuses manual compaction", () =>
    Effect.gen(function* () {
      const { session } = yield* start({ kind: "codex" });
      const { parts } = yield* runTurn({ session, prompt: "Start a subagent" });

      const compact = yield* Effect.flip(rejection(() => session.doCompact()));

      expect(text(parts)).toBe("You said:\n\n> Start a subagent");
      expect(HarnessCapabilityUnsupportedError.isInstance(compact.reason)).toBe(true);
    }),
  );
});

describe("fixture session lifecycle", () => {
  it.effect("detaches with a stable resume state and resumes the turn count", () =>
    Effect.gen(function* () {
      const first = yield* start({ kind: "claudeCode" });

      yield* runTurn({ session: first.session, prompt: "Hello" });

      const state = yield* Effect.promise(() => Promise.resolve(first.session.doDetach()));

      expect(state).toEqual({
        type: "resume-session",
        harnessId: "claude-code",
        specificationVersion: "harness-v1",
        data: { claudeSessionId: "fixture-session-1", fixtureTurns: 1 },
      });

      const resumed = yield* start({ kind: "claudeCode", resumeFrom: state });
      const { parts } = yield* runTurn({ session: resumed.session, prompt: "Hello again" });

      expect(resumed.session.isResume).toBe(true);
      expect(partsOf(parts, "text-start")[0]?.id).toBe("fixture-text-2-1");
    }),
  );

  it.effect("stops a Codex session with its thread id", () =>
    Effect.gen(function* () {
      const { session } = yield* start({ kind: "codex" });

      const state = yield* Effect.promise(() => Promise.resolve(session.doStop()));

      expect(state.data).toEqual({ threadId: "fixture-session-1", fixtureTurns: 0 });
    }),
  );

  it.effect("settles a waiting turn cleanly on detach and as closed on destroy", () =>
    Effect.gen(function* () {
      const detached = yield* start({ kind: "claudeCode" });
      const waiting = yield* startTurn({ session: detached.session, prompt: "Ask me something" });

      yield* TestClock.adjust(Duration.minutes(1));
      yield* Effect.promise(() => Promise.resolve(detached.session.doDetach()));

      expect(yield* settle(waiting.control, Duration.zero)).toEqual(Either.right(undefined));

      const destroyed = yield* start({ kind: "claudeCode" });
      const running = yield* startTurn({ session: destroyed.session, prompt: "Run the long task" });

      yield* TestClock.adjust(Duration.minutes(1));
      yield* Effect.promise(() => Promise.resolve(destroyed.session.doDestroy()));

      const outcome = yield* settle(running.control, Duration.zero);

      expect(Either.isLeft(outcome)).toBe(true);
    }),
  );
});

describe("fixture harness through HarnessAgent", () => {
  it.effect("streams a Claude tool turn with every call validated", () =>
    Effect.gen(function* () {
      const { parts } = yield* agentTurn({ kind: "claudeCode", prompt: "Please edit files" });

      expect(
        Array.map(toolCalls(parts), ({ toolName, invalid }) => ({ toolName, invalid })),
      ).toEqual([
        { toolName: "write", invalid: undefined },
        { toolName: "read", invalid: undefined },
        { toolName: "bash", invalid: undefined },
        { toolName: "edit", invalid: undefined },
      ]);
      expect(Array.some(parts, ({ type }) => type === "error")).toBe(false);
      expect(Array.last(parts).pipe(Option.map(({ type }) => type))).toEqual(Option.some("finish"));
    }),
  );

  it.effect("streams a Codex patch turn with the file change pairs", () =>
    Effect.gen(function* () {
      const { parts } = yield* agentTurn({ kind: "codex", prompt: "Please edit files" });

      expect(Array.map(toolCalls(parts), ({ toolName }) => toolName)).toEqual([
        "apply_patch",
        "fileChange",
        "bash",
        "apply_patch",
        "fileChange",
        "bash",
      ]);
      expect(Array.some(toolCalls(parts), ({ invalid }) => invalid === true)).toBe(false);
      expect(Array.some(parts, ({ type }) => type === "error")).toBe(false);
    }),
  );

  it.effect("validates Codex plan updates and keeps the command actions on shell calls", () =>
    Effect.gen(function* () {
      const { parts } = yield* agentTurn({
        kind: "codex",
        prompt: "Make a plan and read the parser",
      });

      const calls = toolCalls(parts);

      expect(Array.map(calls, ({ toolName, invalid }) => ({ toolName, invalid }))).toEqual([
        { toolName: "update_plan", invalid: undefined },
        { toolName: "bash", invalid: undefined },
        { toolName: "bash", invalid: undefined },
        { toolName: "update_plan", invalid: undefined },
      ]);
      expect(calls[0]?.input).toEqual({
        explanation: "Reading before changing anything.",
        plan: [
          { step: "Read the parser", status: "in_progress" },
          { step: "Find where tokens are defined", status: "pending" },
          { step: "Summarize the findings", status: "pending" },
        ],
      });
      expect(calls[1]?.input).toEqual({
        command: "/bin/bash -lc 'cat src/parser.ts'",
        commandActions: [
          {
            type: "read",
            command: "cat src/parser.ts",
            name: "parser.ts",
            path: "/reintersect/sandbox/src/parser.ts",
          },
        ],
      });
      expect(Array.some(parts, ({ type }) => type === "error")).toBe(false);
    }),
  );

  it.effect("pauses a Claude question turn on a valid askUserQuestions call", () =>
    Effect.gen(function* () {
      const { parts, unfinished } = yield* agentTurn({
        kind: "claudeCode",
        prompt: "Ask me which environment to use",
      });

      expect(
        Array.map(toolCalls(parts), ({ toolName, invalid }) => ({ toolName, invalid })),
      ).toEqual([{ toolName: "askUserQuestions", invalid: undefined }]);
      expect(unfinished).toBe(true);
    }),
  );

  it.effect("pauses a Codex question turn on a valid multiChoice call", () =>
    Effect.gen(function* () {
      const { parts, unfinished } = yield* agentTurn({
        kind: "codex",
        prompt: "Ask me before deploying",
      });

      expect(
        Array.map(toolCalls(parts), ({ toolName, invalid }) => ({ toolName, invalid })),
      ).toEqual([{ toolName: "multiChoice", invalid: undefined }]);
      expect(unfinished).toBe(true);
    }),
  );

  it.effect("ends a Claude /compact turn with the same terminal error as the real harness", () =>
    Effect.gen(function* () {
      const { parts } = yield* agentTurn({ kind: "claudeCode", prompt: "/compact" });

      expect(Array.map(toolCalls(parts), ({ toolName }) => toolName)).toEqual(["compaction"]);
      expect(Array.findLast(parts, ({ type }) => type === "error")).toEqual(
        Option.some({
          type: "error",
          error: expect.objectContaining({
            message: expect.stringContaining("received terminal finish with unclosed step content"),
          }),
        }),
      );
    }),
  );
});
