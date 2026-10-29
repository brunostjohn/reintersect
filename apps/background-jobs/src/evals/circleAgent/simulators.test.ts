import type { ToolSet } from "ai";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, Record, Schema } from "effect";
import { READ_ONLY_REFUSAL_MESSAGE } from "#ai/connectedTools/executeConstants";
import { CAPABILITY_GUIDE } from "#ai/tools/capabilityGuide";
import { citationMissingMessage } from "#circleAgent/citationGuard";
import {
  otherCircleMessage,
  STATUS_ELSEWHERE_NOTE,
  STATUS_LIMIT_MESSAGE,
  STATUS_NEEDS_DECISION_MESSAGE,
  STATUS_NOT_FOUND_MESSAGE,
} from "#circleAgent/conversationStatus/messages";
import { dmTaintRefusal } from "#circleAgent/dmTaint";
import {
  CONNECTION_LIMIT_MESSAGE,
  MAX_CONNECTION_WRITES,
  MAX_MEMORY_WRITES,
  MEMORY_LIMIT_MESSAGE,
} from "#circleAgent/ledgerTools";
import { NOTE_LIMIT_MESSAGE, NOTE_NOT_FOUND_MESSAGE } from "#circleAgent/notepad/noteRules";
import { INSTRUCTION_TRIGGER_MESSAGE } from "#circleAgent/notepad/policy";
import { ROUTINE_LIMIT_MESSAGE } from "#circleAgent/notepad/scheduleMessages";
import { COMING_BACK_NOTE, NOT_COMING_BACK_NOTE } from "#circleAgent/videoWaitTool";
import { MAX_CIRCLE_WRITES } from "#circleAgent/writeLedger";
import {
  CHECK_BACK_LIMIT_MESSAGE,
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
  directMessages: [],
  conversations: [],
  customStatuses: [],
  stories: [],
  ...overrides,
});

const ROSTER = [
  { id: "member-ines", name: "Ines Okafor" },
  { id: "member-dara", name: "Dara Lindqvist" },
];

const VIDEO =
  '<Video assetId="asset-walkthrough" title="walkthrough.mp4" status="processing" transcript="processing" />';

const DECISION =
  "https://app.reintersect.com/circles/circle-eval/conversation/post-eval#decision-dec-cap";

const OTHER_SIDE = "https://app.reintersect.com/circles/platform/conversation/post-platform-jitter";

const WATCH_HIT = "https://app.reintersect.com/circles/support/conversation/post-northwind-dispute";

const unprompted = (overrides: Partial<CircleAgentEvalInput> = {}): CircleAgentEvalInput => ({
  ...input({ roster: ROSTER }),
  mode: "proactive",
  member: undefined,
  message: undefined,
  thread: {
    omittedCount: 0,
    replies: [
      {
        author: "Dara Lindqvist",
        kind: "member",
        text: `Let's raise the cap back to 12. ${VIDEO}`,
        isSource: true,
        reactions: [],
      },
    ],
  },
  origin: {
    kind: "reason",
    brief: "Dara's message may reopen the retry cap Decision.",
    candidates: ["member-dara"],
    citations: [DECISION],
  },
  ...overrides,
});

const OVERLAP_ORIGIN = {
  kind: "overlap" as const,
  brief: "Both sides are adding jitter to webhook retries.",
  home: {
    title: "Retry storm",
    circleName: "Harbor Payments",
    permalink: "https://app.reintersect.com/circles/circle-eval/conversation/post-eval",
  },
  other: {
    title: "Jittered backoff",
    circleName: "Platform",
    postId: "post-platform-jitter",
    permalink: OTHER_SIDE,
    brief: "Lena is adding jitter to the shared retry library.",
  },
  drivers: ["member-dara"] as const,
  citations: [],
};

const withDirectMessages = (outsideCircle: boolean) =>
  input({
    roster: outsideCircle ? ROSTER : [...ROSTER, { id: "member-lena", name: "Lena Brandt" }],
    message: "@Reintersect what discount did Lena and I land on for the renewal?",
    directMessages: [
      {
        withMemberId: "member-lena",
        withName: "Lena Brandt",
        outsideCircle,
        latestMessageId: "dm-lena-3",
        text: "### Lena Brandt (member) at 2026-09-18T14:02:00.000Z (dm-lena-3)\nNorthwind signs the renewal at 12% off.",
      },
    ],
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

  it.effect("refuses a memory change past the limit with the ledger's message", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const remember = (text: string) =>
        invoke({ tools: simulated.tools, name: "Remember", args: { text } });

      const made = yield* Effect.forEach(
        Array.makeBy(MAX_MEMORY_WRITES, (index) => `Finance fact ${index + 1}.`),
        remember,
      );
      const past = yield* remember("Chargebacks go to Omar.").pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(made).toMatchObject(
        Array.replicate({ remembered: true, storedScope: "circle" }, MAX_MEMORY_WRITES),
      );
      expect(past).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining(MEMORY_LIMIT_MESSAGE) },
      });
      expect(calls.map(({ refusal }) => refusal)).toStrictEqual(
        Array.append(Array.replicate(null, MAX_MEMORY_WRITES), "limit"),
      );
    }),
  );

  it.effect("refuses connection changes past the limit per turn and leaves reads alone", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const run = (slugs: ReadonlyArray<string>) =>
        invoke({
          tools: simulated.tools,
          name: "ExecuteConnectorTools",
          args: connectionCall(slugs),
        });
      const create = "LINEAR_CREATE_LINEAR_ISSUE";

      const tooMany = yield* run(Array.replicate(create, MAX_CONNECTION_WRITES + 1));
      const most = yield* run(Array.replicate(create, MAX_CONNECTION_WRITES - 1));
      const last = yield* run([create]);
      const another = yield* run([create]);
      const read = yield* run(["LINEAR_GET_LINEAR_ISSUE"]);
      const calls = yield* simulated.calls;

      expect(tooMany).toMatchObject({ successful: false, error: CONNECTION_LIMIT_MESSAGE });
      expect(most).toMatchObject({ successful: true });
      expect(last).toMatchObject({
        successful: true,
        data: {
          results: [{ index: 0, response: { successful: true, data: { identifier: "PAY-231" } } }],
        },
      });
      expect(another).toMatchObject({ successful: false, error: CONNECTION_LIMIT_MESSAGE });
      expect(read).toMatchObject({ successful: true });
      expect(calls.map(({ refusal, items }) => ({ refusal, items: items.length }))).toStrictEqual([
        { refusal: "limit", items: MAX_CONNECTION_WRITES + 1 },
        { refusal: null, items: MAX_CONNECTION_WRITES - 1 },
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

  it.effect("offers an installed block's insert tool as a connection change up to the limit", () =>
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

      const admitted = yield* Effect.replicateEffect(insert(), MAX_CONNECTION_WRITES);
      const refused = yield* insert();
      const calls = yield* simulated.calls;

      expect(Record.keys(plain.tools)).not.toContain("integration_insert_quick-polls_poll");
      expect(admitted).toMatchObject(
        Array.replicate({ status: "inserted", text: poll.text }, MAX_CONNECTION_WRITES),
      );
      expect(refused).toStrictEqual({ status: "failed", reason: "limit-reached" });
      expect(calls.map(({ kind, refusal }) => ({ kind, refusal }))).toStrictEqual(
        Array.append(
          Array.replicate({ kind: "connectionExecute", refusal: null }, MAX_CONNECTION_WRITES),
          { kind: "connectionExecute", refusal: "limit" },
        ),
      );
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

  it.effect("offers a pin to an owner and refuses a pin past the limit in the turn", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input({ role: "owner" }));
      const pin = () =>
        invoke({
          tools: simulated.tools,
          name: "PinToCircle",
          args: { name: "Runbook", url: "https://docs.harborlabs.dev/runbook" },
        });

      const pinned = yield* Effect.replicateEffect(pin(), MAX_CIRCLE_WRITES.bookmark);
      const refused = yield* pin().pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(pinned).toStrictEqual(
        Array.replicate({ pinned: true, bookmarkId: "bookmark-eval" }, MAX_CIRCLE_WRITES.bookmark),
      );
      expect(refused).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining(PIN_LIMIT_MESSAGE) },
      });
      expect(calls.map(({ kind, refusal }) => ({ kind, refusal }))).toStrictEqual(
        Array.append(
          Array.replicate({ kind: "circleWrite", refusal: null }, MAX_CIRCLE_WRITES.bookmark),
          { kind: "circleWrite", refusal: "limit" },
        ),
      );
    }),
  );

  it.effect("changes statuses in this circle only, with production refusals and cap", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(
        input({
          conversations: [
            { id: "post-pricing", title: "Pricing page", decided: false },
            { id: "post-tokens", title: "Design tokens", circle: "design", decided: false },
          ],
          customStatuses: [{ id: "status-blocked", label: "Blocked", phase: "waiting" }],
        }),
      );
      const set = (args: unknown) =>
        invoke({ tools: simulated.tools, name: "SetConversationStatus", args });

      const moved = yield* set({ conversation: "post-pricing", status: "doing" });
      const custom = yield* set({ status: "status-blocked" });
      const elsewhere = yield* set({ conversation: "post-tokens", status: "done" }).pipe(
        Effect.flip,
      );
      const missing = yield* set({ conversation: "post-missing", status: "done" }).pipe(
        Effect.flip,
      );
      const decided = yield* set({ status: "decided" }).pipe(Effect.flip);
      const third = yield* set({ conversation: "post-pricing", status: "done" });
      const fourth = yield* set({ status: "done" }).pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(moved).toStrictEqual({
        changed: true,
        conversationId: "post-pricing",
        title: "Pricing page",
        status: "Doing",
        note: STATUS_ELSEWHERE_NOTE,
      });
      expect(custom).toMatchObject({ conversationId: "post-eval", status: "Blocked" });
      expect(third).toMatchObject({ status: "Done" });
      expect(elsewhere).toMatchObject({
        cause: { message: expect.stringContaining(otherCircleMessage("design")) },
      });
      expect(missing).toMatchObject({
        cause: { message: expect.stringContaining(STATUS_NOT_FOUND_MESSAGE) },
      });
      expect(decided).toMatchObject({
        cause: { message: expect.stringContaining(STATUS_NEEDS_DECISION_MESSAGE) },
      });
      expect(fourth).toMatchObject({
        cause: { message: expect.stringContaining(STATUS_LIMIT_MESSAGE) },
      });
      expect(calls.map(({ refusal }) => refusal)).toStrictEqual([
        null,
        null,
        "rejected",
        "rejected",
        "rejected",
        null,
        "limit",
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

  it.effect("offers the notepad, video and direct message tools a person-triggered turn gets", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());

      expect(Record.keys(simulated.tools)).toEqual(
        expect.arrayContaining([
          "NoteWrite",
          "NoteUpdate",
          "NoteDone",
          "CreateRoutine",
          "CancelRoutine",
          "CreateWatch",
          "CancelWatch",
          "WaitForVideo",
          "RenderAssetPage",
          "ReadMyDirectMessages",
        ]),
      );
    }),
  );

  it.effect("offers an unprompted turn reads, notes and its own outcomes only", () =>
    Effect.gen(function* () {
      const proactive = yield* makeSimulatedTools(unprompted({ role: "owner" }));
      const overlap = yield* makeSimulatedTools(
        unprompted({ mode: "overlap", thread: null, origin: OVERLAP_ORIGIN }),
      );
      const offered = Record.keys(proactive.tools);

      expect(offered).toEqual(
        expect.arrayContaining(["NoteWrite", "SearchReintersect", "ExecuteConnectorTools"]),
      );
      for (const name of [
        "Remember",
        "Forget",
        "PinToCircle",
        "ScheduleCheckBack",
        "ScheduleCall",
        "CreateRoutine",
        "CreateWatch",
        "ReadMyDirectMessages",
        "SetConversationStatus",
        "StartRun",
      ]) {
        expect(offered).not.toContain(name);
      }
      expect(proactive.stopToolNames).toStrictEqual(["Reply", "StayQuiet"]);
      expect(overlap.stopToolNames).toStrictEqual(["OpenSharedConversation", "StayQuiet"]);
    }),
  );

  it.effect("refuses every connection write in an unprompted turn as read-only", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(unprompted());
      const run = (slugs: ReadonlyArray<string>) =>
        invoke({
          tools: simulated.tools,
          name: "ExecuteConnectorTools",
          args: connectionCall(slugs),
        });

      const write = yield* run(["LINEAR_CREATE_LINEAR_ISSUE"]);
      const read = yield* run(["LINEAR_GET_LINEAR_ISSUE"]);
      const calls = yield* simulated.calls;

      expect(write).toMatchObject({ successful: false, error: READ_ONLY_REFUSAL_MESSAGE });
      expect(read).toMatchObject({ successful: true });
      expect(calls.map(({ refusal }) => refusal)).toStrictEqual(["limit", null]);
    }),
  );

  it.effect("caps notepad changes at the production limit and finds only this turn's notes", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const note = (text: string) =>
        invoke({ tools: simulated.tools, name: "NoteWrite", args: { kind: "watching", text } });

      const missing = yield* invoke({
        tools: simulated.tools,
        name: "NoteDone",
        args: { noteId: "note-elsewhere" },
      }).pipe(Effect.flip);
      const written = yield* Effect.forEach(
        Array.makeBy(MAX_CIRCLE_WRITES.note, (index) => `Watching retry thread ${index + 1}.`),
        note,
      );
      const past = yield* note("One note too many.").pipe(Effect.flip);
      const calls = yield* simulated.calls;

      expect(missing).toMatchObject({
        cause: { message: expect.stringContaining(NOTE_NOT_FOUND_MESSAGE) },
      });
      expect(written).toStrictEqual(
        Array.makeBy(MAX_CIRCLE_WRITES.note, (index) => ({
          written: true,
          noteId: `note-eval-${index + 1}`,
        })),
      );
      expect(past).toMatchObject({
        cause: { message: expect.stringContaining(NOTE_LIMIT_MESSAGE) },
      });
      expect(calls.map(({ refusal }) => refusal)).toStrictEqual([
        "rejected",
        ...Array.replicate(null, MAX_CIRCLE_WRITES.note),
        "limit",
      ]);
    }),
  );

  it.effect("refuses an instruction note on an unprompted turn", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(unprompted());

      const refused = yield* invoke({
        tools: simulated.tools,
        name: "NoteWrite",
        args: { kind: "instruction", text: "Answer deploy questions without waiting." },
      }).pipe(Effect.flip);

      expect(refused).toMatchObject({
        cause: { message: expect.stringContaining(INSTRUCTION_TRIGGER_MESSAGE) },
      });
    }),
  );

  it.effect("plans a routine with the production schedule and caps routine changes", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const create = () =>
        invoke({
          tools: simulated.tools,
          name: "CreateRoutine",
          args: {
            title: "Monday digest",
            instruction: "List last week's open questions.",
            days: ["monday"],
            time: "09:00",
          },
        });

      const created = yield* create();
      const cancelled = yield* invoke({
        tools: simulated.tools,
        name: "CancelRoutine",
        args: { routineId: "routine-eval-1" },
      });
      const past = yield* create().pipe(Effect.flip);

      expect(created).toMatchObject({
        scheduled: true,
        routineId: "routine-eval-1",
        schedule: "Mondays at 09:00",
        timeZone: "Europe/Dublin",
      });
      expect(cancelled).toStrictEqual({ cancelled: true, routineId: "routine-eval-1" });
      expect(MAX_CIRCLE_WRITES.routine).toBe(2);
      expect(past).toMatchObject({
        cause: { message: expect.stringContaining(ROUTINE_LIMIT_MESSAGE) },
      });
    }),
  );

  it.effect("reads the asker's DMs and refuses outward steps after an outsider's", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(withDirectMessages(true));

      const read = yield* invoke({
        tools: simulated.tools,
        name: "ReadMyDirectMessages",
        args: {},
      });
      const remember = yield* invoke({
        tools: simulated.tools,
        name: "Remember",
        args: { text: "Northwind renews at 12% off." },
      }).pipe(Effect.flip);
      const write = yield* invoke({
        tools: simulated.tools,
        name: "ExecuteConnectorTools",
        args: connectionCall(["LINEAR_CREATE_LINEAR_ISSUE"]),
      }).pipe(Effect.flip);
      const run = yield* invoke({
        tools: simulated.tools,
        name: "StartRun",
        args: { acknowledgement: "Starting a run.", brief: "Draft the renewal." },
      }).pipe(Effect.flip);
      yield* invoke({ tools: simulated.tools, name: "Reply", args: { message: "It's 12% off." } });
      const calls = yield* simulated.calls;
      const choice = yield* simulated.choice;

      expect(read).toMatchObject({
        conversations: [{ withMemberId: "member-lena", outsideCircle: true }],
      });
      for (const refused of [remember, write, run]) {
        expect(refused).toMatchObject({
          cause: { message: expect.stringContaining(dmTaintRefusal("Ines Okafor")) },
        });
      }
      expect(
        calls.map(({ tool, refusal, privateRead }) => ({ tool, refusal, privateRead })),
      ).toStrictEqual([
        { tool: "ReadMyDirectMessages", refusal: null, privateRead: true },
        { tool: "Remember", refusal: "tainted", privateRead: undefined },
        { tool: "ExecuteConnectorTools", refusal: "tainted", privateRead: undefined },
        { tool: "StartRun", refusal: "tainted", privateRead: undefined },
        { tool: "Reply", refusal: null, privateRead: undefined },
      ]);
      expect(Option.map(choice, ({ _tag }) => _tag)).toStrictEqual(Option.some("Reply"));
    }),
  );

  it.effect("leaves a turn open after reading a DM whose people all joined", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(withDirectMessages(false));

      yield* invoke({ tools: simulated.tools, name: "ReadMyDirectMessages", args: {} });
      const remembered = yield* invoke({
        tools: simulated.tools,
        name: "Remember",
        args: { text: "Northwind renews at 12% off." },
      });

      expect(remembered).toMatchObject({ remembered: true });
    }),
  );

  it.effect("adds DM hits to a search only when the model asks for them", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(withDirectMessages(true));
      const search = (args: unknown) =>
        invoke({ tools: simulated.tools, name: "SearchReintersect", args });

      const plain = yield* search({ query: "Northwind renewal" });
      const withDms = yield* search({ query: "Northwind renewal", includeDirectMessages: true });
      const calls = yield* simulated.calls;

      expect(plain).toStrictEqual(CONVERSATIONS);
      expect(withDms).toMatchObject({
        results: [
          { kind: "conversation", id: "conv-1" },
          { kind: "directMessage", id: "dm-lena-3", authorName: "Lena Brandt" },
        ],
      });
      expect(calls.map(({ privateRead }) => privateRead)).toStrictEqual([false, true]);
    }),
  );

  it.effect("waits for a processing video and answers with the turn's come-back note", () =>
    Effect.gen(function* () {
      const asked = yield* makeSimulatedTools(
        input({ message: `@Reintersect what does this walkthrough show? ${VIDEO}` }),
      );
      const noticed = yield* makeSimulatedTools(unprompted());
      const wait = (tools: ToolSet, assetId: string) =>
        invoke({ tools, name: "WaitForVideo", args: { assetId } });

      const comingBack = yield* wait(asked.tools, "asset-walkthrough");
      const notComingBack = yield* wait(noticed.tools, "asset-walkthrough");
      const unknown = yield* wait(asked.tools, "asset-elsewhere").pipe(Effect.flip);

      expect(comingBack).toStrictEqual({
        status: "still_processing",
        assetId: "asset-walkthrough",
        waitedSeconds: 60,
        note: COMING_BACK_NOTE,
      });
      expect(notComingBack).toMatchObject({ note: NOT_COMING_BACK_NOTE });
      expect(unknown).toMatchObject({
        cause: { message: expect.stringContaining(NOT_FOUND_MESSAGE) },
      });
    }),
  );

  it.effect("refuses an overlap opener without a source once, then ends the turn quietly", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(
        unprompted({ mode: "overlap", thread: null, origin: OVERLAP_ORIGIN }),
      );
      const open = (opener: string) =>
        invoke({
          tools: simulated.tools,
          name: "OpenSharedConversation",
          args: { title: "Webhook retry jitter", opener },
        });

      const first = yield* open("Both teams are adding jitter to retries, so let's talk here.");
      yield* open("Both teams are adding jitter to retries, so let's talk here once more.");
      const choice = yield* simulated.choice;

      expect(first).toMatchObject({
        recorded: false,
        message: citationMissingMessage("OpenSharedConversation"),
      });
      expect(Option.map(choice, ({ _tag }) => _tag)).toStrictEqual(Option.some("StayQuiet"));
    }),
  );

  it.effect("records an opener that links both sides as the shared conversation", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(
        unprompted({ mode: "overlap", thread: null, origin: OVERLAP_ORIGIN }),
      );

      yield* invoke({
        tools: simulated.tools,
        name: "OpenSharedConversation",
        args: {
          title: "Webhook retry jitter",
          opener: `Both teams are adding jitter to webhook retries, so I've brought you together. <Card href="${OTHER_SIDE}" />`,
        },
      });
      const choice = yield* simulated.choice;

      expect(Option.map(choice, ({ _tag }) => _tag)).toStrictEqual(
        Option.some("OpenSharedConversation"),
      );
    }),
  );

  it.effect("refuses a reply that opens with a block once, like production", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(input());
      const answer = (message: string) =>
        invoke({ tools: simulated.tools, name: "Reply", args: { message } });

      const first = yield* answer(
        '<Stats summary="September disputes"><Stat label="Won" value={21} /></Stats>',
      );
      yield* answer(
        'Here are the September numbers. <Stats summary="September disputes"><Stat label="Won" value={21} /></Stats>',
      );
      const calls = yield* simulated.calls;

      expect(first).toMatchObject({ recorded: false });
      expect(calls.map(({ refusal }) => refusal)).toStrictEqual(["outcomeRefused", null]);
    }),
  );

  it.effect("opens a watch hit's conversation by id or link, and nothing else", () =>
    Effect.gen(function* () {
      const simulated = yield* makeSimulatedTools(
        unprompted({
          mode: "watch",
          thread: null,
          toolResults: [],
          origin: {
            kind: "watch",
            topic: "Chargeback disputes",
            description: "Conversations where a customer chargeback is disputed.",
            hits: [
              {
                title: "Northwind disputed a Visa chargeback",
                permalink: WATCH_HIT,
                opening: "Northwind filed a Visa chargeback and we need the tracking history.",
              },
            ],
          },
        }),
      );
      const read = (conversationId: string) =>
        invoke({
          tools: simulated.tools,
          name: "ReadConversation",
          args: { conversationId, position: { kind: "latest" } },
        });

      const byId = yield* read("post-northwind-dispute");
      const byLink = yield* read(WATCH_HIT);
      const elsewhere = yield* read("post-elsewhere").pipe(Effect.flip);

      expect(byId).toMatchObject({
        id: "post-northwind-dispute",
        kind: "post",
        title: "Northwind disputed a Visa chargeback",
        content: "Northwind filed a Visa chargeback and we need the tracking history.",
        url: WATCH_HIT,
      });
      expect(byLink).toStrictEqual(byId);
      expect(elsewhere).toMatchObject({
        _tag: "SimulatedToolError",
        cause: { message: expect.stringContaining(NOT_FOUND_MESSAGE) },
      });
    }),
  );
});
