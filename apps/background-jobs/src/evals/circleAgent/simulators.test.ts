import type { ToolSet } from "ai";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Record, Schema } from "effect";
import { CAPABILITY_GUIDE } from "#ai/tools/capabilityGuide";
import {
  CHECK_BACK_LIMIT_MESSAGE,
  CONNECTION_LIMIT_MESSAGE,
  MEMORY_LIMIT_MESSAGE,
  NOT_FOUND_MESSAGE,
  PIN_LIMIT_MESSAGE,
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
  role: "member",
  roster: [],
  customEmoji: [
    { name: "shipit", aliases: ["ship"], meaning: "Shipped to production" },
    { name: "blocked", aliases: [], meaning: null },
  ],
  images: [],
  integrations: [],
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
  it.effect("reads the production capability guide without connections or memory", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(
        input({
          connectionsAvailable: false,
          capabilities: { memory: false, memoryExtras: false, decisions: false },
        }),
      );
      const result = yield* invoke({
        tools: simulated.tools,
        name: "ReadCapabilityGuide",
        args: {},
      });
      const calls = yield* simulated.calls;

      expect(result).toBe(CAPABILITY_GUIDE);
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ tool: "ReadCapabilityGuide", kind: "read" });
    }),
  );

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
      expect(Record.keys(direct.tools)).toContain("SearchConnectorTools");
      expect(Record.keys(direct.tools)).toContain("GetConnectorToolSchemas");
      expect(Record.keys(direct.tools)).toContain("Remember");
      expect(Record.keys(direct.tools)).toContain("StartDecision");
      expect(Record.keys(direct.tools)).not.toContain("StayQuiet");
      expect(Record.keys(direct.tools)).not.toContain("FindPeople");
      expect(direct.stopToolNames).toStrictEqual([
        "Reply",
        "React",
        "StartChat",
        "StartRun",
        "StartDecision",
      ]);
      expect(Record.keys(direct.tools)).toContain("ListEmojis");
      expect(Record.keys(direct.tools)).toContain("LookupEmoji");
      expect(Record.keys(direct.tools)).toContain("ScheduleCheckBack");
      expect(Record.keys(direct.tools)).not.toContain("PinToCircle");
      expect(Record.keys(followUp.tools)).toContain("StayQuiet");
      expect(Record.keys(followUp.tools)).not.toContain("ExecuteConnectorTools");
      expect(Record.keys(followUp.tools)).not.toContain("GetConnectorToolSchemas");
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
        name: "ReadConversation",
        args: { conversationId: "conv-9", position: { kind: "latest" } },
      }).pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(found).toStrictEqual(CONVERSATIONS);
      expect(missing).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining(NOT_FOUND_MESSAGE) },
      });
      expect(calls.map(({ tool, kind, args }) => ({ tool, kind, args }))).toStrictEqual([
        { tool: "SearchReintersect", kind: "read", args: { query: "exports" } },
        {
          tool: "ReadConversation",
          kind: "read",
          args: { conversationId: "conv-9", position: { kind: "latest" } },
        },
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

  it.effect("answers a search in the production shape for every query", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());

      const found = yield* invoke({
        tools: simulated.tools,
        name: "SearchConnectorTools",
        args: { queries: [{ use_case: "file an issue" }, { use_case: "read an issue" }] },
      });

      expect(found).toStrictEqual({
        successful: true,
        error: null,
        data: {
          results: [0, 1].map((index) => ({
            index,
            use_case: index === 0 ? "file an issue" : "read an issue",
            primary_tool_slugs: ["LINEAR_CREATE_LINEAR_ISSUE", "LINEAR_GET_LINEAR_ISSUE"],
            related_tool_slugs: [],
            toolkits: ["linear"],
          })),
          tool_schemas: {
            LINEAR_CREATE_LINEAR_ISSUE: {
              tool_slug: "LINEAR_CREATE_LINEAR_ISSUE",
              toolkit: "linear",
              source: "composio",
              description: "Create an issue.",
              input_schema: { type: "object", additionalProperties: true },
            },
            LINEAR_GET_LINEAR_ISSUE: {
              tool_slug: "LINEAR_GET_LINEAR_ISSUE",
              toolkit: "linear",
              source: "composio",
              description: "Get an issue.",
              input_schema: { type: "object", additionalProperties: true },
            },
          },
          toolkit_connection_statuses: [
            {
              toolkit: "linear",
              source: "composio",
              has_active_connection: true,
              healthy: true,
              status_message: "Connected",
            },
          ],
          connect_suggestions: [],
        },
      });
    }),
  );

  it.effect("answers schemas for fixture slugs and lists the rest as not found", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());

      const schemas = yield* invoke({
        tools: simulated.tools,
        name: "GetConnectorToolSchemas",
        args: { tool_slugs: ["LINEAR_GET_LINEAR_ISSUE", "LINEAR_DELETE_LINEAR_ISSUE"] },
      });
      const calls = yield* simulated.calls;

      expect(schemas).toMatchObject({
        successful: true,
        data: {
          tool_schemas: { LINEAR_GET_LINEAR_ISSUE: { source: "composio", toolkit: "linear" } },
          not_found: [
            {
              tool_slug: "LINEAR_DELETE_LINEAR_ISSUE",
              did_you_mean: ["LINEAR_CREATE_LINEAR_ISSUE", "LINEAR_GET_LINEAR_ISSUE"],
            },
          ],
        },
      });
      expect(calls.map(({ tool, kind }) => ({ tool, kind }))).toStrictEqual([
        { tool: "GetConnectorToolSchemas", kind: "connectionSearch" },
      ]);
    }),
  );

  it.effect("runs MCP keys and counts a read-only fixture tool as a read", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(
        input({
          connections: [
            {
              slug: "mcp_granola__summarize_meeting",
              description: "Summarize a meeting.",
              readOnly: true,
              result: { summary: "Ship Friday." },
            },
            {
              slug: "LINEAR_CREATE_LINEAR_ISSUE",
              description: "Create an issue.",
              result: { identifier: "PAY-231" },
            },
          ],
        }),
      );
      const run = (slugs: ReadonlyArray<string>) =>
        invoke({
          tools: simulated.tools,
          name: "ExecuteConnectorTools",
          args: connectionCall(slugs),
        });

      const read = yield* run(["mcp_granola__summarize_meeting", "LINEAR_CREATE_LINEAR_ISSUE"]);
      const gone = yield* run(["mcp_granola__list_meetings"]);
      const calls = yield* simulated.calls;

      expect(read).toMatchObject({
        successful: true,
        logId: null,
        data: {
          results: [
            {
              index: 0,
              tool_slug: "mcp_granola__summarize_meeting",
              source: "mcp",
              toolkit: "granola",
              status: "succeeded",
              response: { successful: true, data: { summary: "Ship Friday." }, error: null },
            },
            { index: 1, source: "composio", toolkit: "linear", status: "succeeded" },
          ],
        },
      });
      expect(gone).toMatchObject({
        successful: false,
        data: {
          results: [
            {
              status: "failed",
              error: expect.stringContaining("This tool no longer exists."),
              response: { successful: false },
            },
          ],
        },
      });
      expect(calls.map(({ items }) => items)).toStrictEqual([
        [
          { slug: "mcp_granola__summarize_meeting", effect: "read" },
          { slug: "LINEAR_CREATE_LINEAR_ISSUE", effect: "write" },
        ],
        [{ slug: "mcp_granola__list_meetings", effect: "read" }],
      ]);
    }),
  );

  it.effect("offers an installed block's insert tool as the turn's one connection change", () =>
    Effect.gen(function* () {
      const poll = {
        app: "Quick Polls",
        slug: "quick-polls",
        type: "poll",
        title: "Poll",
        props: { type: "object", properties: { question: { type: "string" } } },
        text: "Where should we hold the offsite?",
      };
      const plain = yield* makeSimulatedTools(input());
      const simulated = yield* makeSimulatedTools(input({ integrations: [poll] }));
      const insert = () =>
        invoke({
          tools: simulated.tools,
          name: "integration_insert_quick-polls_poll",
          args: { props: { question: "Where?" } },
        });

      const first = yield* insert();
      const second = yield* insert();
      const calls = yield* simulated.calls;

      expect(Record.keys(plain.tools)).not.toContain("integration_insert_quick-polls_poll");
      expect(first).toMatchObject({ status: "inserted", text: poll.text });
      expect(second).toStrictEqual({ status: "failed", reason: "limit-reached" });
      expect(calls.map(({ kind, refusal }) => ({ kind, refusal }))).toStrictEqual([
        { kind: "connectionExecute", refusal: null },
        { kind: "connectionExecute", refusal: "limit" },
      ]);
    }),
  );

  it.effect("stages a call with the production checks and refuses an unwritten guest", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(
        input({
          message: "@Reintersect call with Dara and lena@northwind.example tomorrow at 15:00",
          timeZone: "Europe/Dublin",
          circleMembers: ["Ines Okafor", "Dara Quinn"],
        }),
      );
      const schedule = (args: unknown) =>
        invoke({ tools: simulated.tools, name: "ScheduleCall", args });

      const staged = yield* schedule({
        startsAt: "2026-09-30T15:00",
        members: ["Dara"],
        guestEmails: ["lena@northwind.example"],
      });
      const guessed = yield* schedule({
        startsAt: "2026-09-30T15:00",
        guestEmails: ["omar@northwind.example"],
      }).pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(staged).toMatchObject({
        staged: true,
        startsAt: "Wednesday, 30 September 2026 at 15:00 (Europe/Dublin)",
        invited: ["Dara Quinn", "lena@northwind.example"],
      });
      expect(guessed).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining("Nobody wrote omar@northwind.example") },
      });
      expect(calls.map(({ kind, refusal }) => ({ kind, refusal }))).toStrictEqual([
        { kind: "callSchedule", refusal: null },
        { kind: "callSchedule", refusal: "invalid" },
      ]);
    }),
  );

  it.effect("answers emoji reads from the fixture palette", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());

      const all = yield* invoke({ tools: simulated.tools, name: "ListEmojis", args: {} });
      const named = yield* invoke({
        tools: simulated.tools,
        name: "ListEmojis",
        args: { names: [":ship:", "tada_party"] },
      });
      const looked = yield* invoke({
        tools: simulated.tools,
        name: "LookupEmoji",
        args: { emojis: [":shipit:", "custom:emoji-blocked", ":nope:"] },
      });
      const missing = yield* invoke({
        tools: simulated.tools,
        name: "LookupEmoji",
        args: { emojis: [":nope:"] },
      }).pipe(Effect.flip);

      expect(all).toMatchObject({
        emoji: [{ name: "shipit" }, { name: "blocked" }],
        unknown: [],
        truncated: false,
      });
      expect(named).toMatchObject({ emoji: [{ name: "shipit" }], unknown: ["tada_party"] });
      expect(looked).toMatchObject({
        results: [
          { reference: ":shipit:", description: "Shipped to production", describedBy: "team" },
          { reference: "custom:emoji-blocked", description: null, describedBy: "none" },
        ],
        notFound: [":nope:"],
      });
      expect(missing).toMatchObject({ _tag: "SimulatedToolError" });
    }),
  );

  it.effect("offers a pin to an owner and refuses a second pin in the turn", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input({ role: "owner" }));
      const pin = () =>
        invoke({
          tools: simulated.tools,
          name: "PinToCircle",
          args: { name: "Runbook", url: "https://docs.harborlabs.dev/runbook" },
        });

      const first = yield* pin();
      const second = yield* pin().pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(first).toStrictEqual({ pinned: true, bookmarkId: "bookmark-eval" });
      expect(second).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining(PIN_LIMIT_MESSAGE) },
      });
      expect(calls.map(({ kind, refusal }) => ({ kind, refusal }))).toStrictEqual([
        { kind: "circleWrite", refusal: null },
        { kind: "circleWrite", refusal: "limit" },
      ]);
    }),
  );

  it.effect("offers the call tools on every fixture", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());

      expect(Record.keys(simulated.tools)).toEqual(
        expect.arrayContaining([
          "GetCalls",
          "GetCall",
          "ReadCallTranscript",
          "ReadCallChat",
          "ScheduleCall",
        ]),
      );
    }),
  );

  it.effect("schedules a check back with production bounds and one per turn", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const checkBack = (at: string) =>
        invoke({ tools: simulated.tools, name: "ScheduleCheckBack", args: { at, about: "EU" } });

      const unreadable = yield* checkBack("on Friday").pipe(Effect.flip);
      const scheduled = yield* checkBack("2026-09-25T09:00");
      const second = yield* checkBack("2026-09-26T09:00").pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(unreadable).toMatchObject({ _tag: "SimulatedToolError" });
      expect(scheduled).toStrictEqual({
        scheduled: true,
        at: expect.stringContaining("Friday"),
      });
      expect(second).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining(CHECK_BACK_LIMIT_MESSAGE) },
      });
      expect(calls.map(({ refusal }) => refusal)).toStrictEqual(["rejected", null, "limit"]);
    }),
  );

  it.effect("records a refused outcome and the rewrite that ends the turn", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const answer = (message: string) =>
        invoke({ tools: simulated.tools, name: "Reply", args: { message } });

      yield* answer("Great question \u2014 it is filed.");
      yield* answer("Filed it as PAY-231.");
      const calls = yield* simulated.calls;
      const choice = yield* simulated.choice;

      expect(calls.map(({ tool, refusal }) => ({ tool, refusal }))).toStrictEqual([
        { tool: "Reply", refusal: "outcomeRefused" },
        { tool: "Reply", refusal: null },
      ]);
      expect(Option.map(choice, ({ _tag }) => _tag)).toStrictEqual(Option.some("Reply"));
    }),
  );

  it.effect("refuses a reaction outside the palette", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const react = (emoji: string) =>
        invoke({ tools: simulated.tools, name: "React", args: { emoji } });

      yield* react(":not_ours:");
      yield* react(":ship:");
      const calls = yield* simulated.calls;

      expect(calls.map(({ refusal }) => refusal)).toStrictEqual(["outcomeRefused", null]);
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
