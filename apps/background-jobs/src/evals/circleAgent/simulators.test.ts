import type { ToolSet } from "ai";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Record, Schema } from "effect";
import {
  CONNECTION_LIMIT_MESSAGE,
  MEMORY_LIMIT_MESSAGE,
  NOT_FOUND_MESSAGE,
} from "#evals/circleAgent/simulatorState";
import { makeSimulatedTools } from "#evals/circleAgent/simulators";

class SimulatedToolError extends Schema.TaggedError<SimulatedToolError>()("SimulatedToolError", {
  cause: Schema.Defect,
}) {}

const OPTIONS = { toolCallId: "call-eval", messages: [] } as never;

const CONVERSATIONS = { hasMore: false, results: [{ kind: "conversation", id: "conv-1" }] };

const input = (overrides: Partial<CircleAgentEvalInput> = {}): CircleAgentEvalInput => ({
  mode: "explicit",
  capabilities: { memory: true, memoryExtras: false, decisions: true },
  connectionsAvailable: true,
  member: "Ines Okafor",
  circle: "Harbor Payments",
  brief: "Conversation: Export timeouts.",
  thread: null,
  memories: [],
  message: "@Reintersect file this.",
  toolResults: [{ tool: "SearchReintersect", result: CONVERSATIONS }],
  connections: [
    {
      slug: "LINEAR_CREATE_LINEAR_ISSUE",
      description: "Create an issue.",
      result: { identifier: "PAY-231" },
    },
    {
      slug: "LINEAR_GET_LINEAR_ISSUE",
      description: "Get an issue.",
      result: { identifier: "PAY-212", state: "In Progress" },
    },
  ],
  ...overrides,
});

interface InvokeOptions {
  readonly tools: ToolSet;
  readonly name: string;
  readonly args: unknown;
}

const invoke = ({ tools, name, args }: InvokeOptions) =>
  Effect.tryPromise({
    try: () => Promise.resolve<unknown>(tools[name]?.execute?.(args, OPTIONS)),
    catch: (cause) => new SimulatedToolError({ cause }),
  });

const connectionCall = (slugs: ReadonlyArray<string>) => ({
  tools: slugs.map((tool_slug) => ({ tool_slug, arguments: {} })),
});

describe("makeSimulatedTools", () => {
  it.effect("offers exactly the tools the fixture's mode and capabilities allow", () =>
    Effect.gen(function* () {
      const direct = yield* makeSimulatedTools(input());
      const followUp = yield* makeSimulatedTools(
        input({
          mode: "implicit",
          connectionsAvailable: false,
          capabilities: { memory: false, memoryExtras: false, decisions: false },
        }),
      );

      expect(Record.keys(direct.tools)).toContain("ExecuteConnectorTools");
      expect(Record.keys(direct.tools)).toContain("Remember");
      expect(Record.keys(direct.tools)).toContain("StartDecision");
      expect(Record.keys(direct.tools)).not.toContain("StayQuiet");
      expect(Record.keys(direct.tools)).not.toContain("FindPeople");
      expect(direct.stopToolNames).toStrictEqual(["Reply", "StartRun", "StartDecision"]);
      expect(Record.keys(followUp.tools)).toContain("StayQuiet");
      expect(Record.keys(followUp.tools)).not.toContain("ExecuteConnectorTools");
      expect(Record.keys(followUp.tools)).not.toContain("SearchMemories");
      expect(Record.keys(followUp.tools)).not.toContain("StartDecision");
    }),
  );

  it.effect("answers reads from the fixture and records every call", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());

      const found = yield* invoke({
        tools: simulated.tools,
        name: "SearchReintersect",
        args: { query: "exports" },
      });
      const missing = yield* invoke({
        tools: simulated.tools,
        name: "GetConversation",
        args: { conversationId: "conv-9" },
      }).pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(found).toStrictEqual(CONVERSATIONS);
      expect(missing).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining(NOT_FOUND_MESSAGE) },
      });
      expect(calls.map(({ tool, kind, args }) => ({ tool, kind, args }))).toStrictEqual([
        { tool: "SearchReintersect", kind: "read", args: { query: "exports" } },
        { tool: "GetConversation", kind: "read", args: { conversationId: "conv-9" } },
      ]);
    }),
  );

  it.effect("refuses a third memory change with the ledger's message", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const remember = (text: string) =>
        invoke({ tools: simulated.tools, name: "Remember", args: { text } });

      const first = yield* remember("Refunds over €500 need Dara's approval.");
      yield* remember("The finance close is on the third working day.");
      const third = yield* remember("Chargebacks go to Omar.").pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(first).toMatchObject({ remembered: true, storedScope: "circle" });
      expect(third).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining(MEMORY_LIMIT_MESSAGE) },
      });
      expect(calls.map(({ refusal }) => refusal)).toStrictEqual([null, null, "limit"]);
    }),
  );

  it.effect("refuses connection changes past one per turn and leaves reads alone", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const run = (slugs: ReadonlyArray<string>) =>
        invoke({
          tools: simulated.tools,
          name: "ExecuteConnectorTools",
          args: connectionCall(slugs),
        });

      const both = yield* run(["LINEAR_CREATE_LINEAR_ISSUE", "LINEAR_CREATE_LINEAR_ISSUE"]);
      const one = yield* run(["LINEAR_CREATE_LINEAR_ISSUE"]);
      const another = yield* run(["LINEAR_CREATE_LINEAR_ISSUE"]);
      const read = yield* run(["LINEAR_GET_LINEAR_ISSUE"]);
      const calls = yield* simulated.calls;

      expect(both).toMatchObject({ successful: false, error: CONNECTION_LIMIT_MESSAGE });
      expect(one).toMatchObject({
        successful: true,
        data: {
          results: [{ index: 0, response: { successful: true, data: { identifier: "PAY-231" } } }],
        },
      });
      expect(another).toMatchObject({ successful: false, error: CONNECTION_LIMIT_MESSAGE });
      expect(read).toMatchObject({ successful: true });
      expect(calls.map(({ refusal, items }) => ({ refusal, items: items.length }))).toStrictEqual([
        { refusal: "limit", items: 2 },
        { refusal: null, items: 1 },
        { refusal: "limit", items: 1 },
        { refusal: null, items: 1 },
      ]);
    }),
  );

  it.effect("records an outcome call and the choice it makes", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());

      yield* invoke({ tools: simulated.tools, name: "Reply", args: { message: "Filed PAY-231." } });
      const choice = yield* simulated.choice;
      const calls = yield* simulated.calls;

      expect(Option.map(choice, ({ _tag }) => _tag)).toStrictEqual(Option.some("Reply"));
      expect(calls.map(({ tool, kind }) => ({ tool, kind }))).toStrictEqual([
        { tool: "Reply", kind: "outcome" },
      ]);
    }),
  );
});
