import type { StoryGate } from "@reintersect/effect/schema";
import type { ToolSet } from "ai";
import type { StoryTaskLogRow } from "#stories/task/types";
import type {
  StoryEvidenceRegistry,
  StoryPassBuilt,
  StoryReadFacts,
} from "#stories/write/loopTypes";
import type { StoryPassContext } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { OpenRouterModelsTest, tool } from "@reintersect/effect/ai";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import {
  Array,
  ConfigProvider,
  Effect,
  HashMap,
  Layer,
  Option,
  Order,
  Ref,
  Runtime,
  Schema,
} from "effect";
import { STORY_CROSS_PROVIDER_MODEL, STORY_FRONTIER_MODEL } from "#stories/model/routes";
import { makeStoryTaskLogMemory, openRouterError } from "#stories/task/testFixtures";
import { STORY_WRITER_MAX_STEPS, STORY_WRITER_TERMINAL_FROM_STEP } from "#stories/write/bounds";
import { STORY_WRITER_NO_CHANGE_TOOL, STORY_WRITER_SUBMIT_TOOL } from "#stories/write/instructions";
import { runWriterLoop } from "#stories/write/loop";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { STORY_WRITER_PROMPT_VERSION } from "#stories/write/prompt";
import { applySearch, EMPTY_READ_FACTS } from "#stories/write/readRecords";
import { makeStoryEvidenceRegistry } from "#stories/write/registry";
import {
  addHistory,
  block,
  CIRCLE_GATE,
  NOW,
  paragraph,
  passContext,
  rewriteNow,
  sentence,
  submitted,
  titleBlock,
  utc,
} from "#stories/write/testFixtures";
import { checkedReadTool, citableSearchInput } from "#stories/write/toolkit";

const StreamRequest = Schema.Struct({
  model: Schema.String,
  messages: Schema.Array(
    Schema.Struct({
      role: Schema.String,
      content: Schema.optional(Schema.Unknown),
      tool_call_id: Schema.optional(Schema.String),
    }),
  ),
  tools: Schema.optional(
    Schema.Array(Schema.Struct({ function: Schema.Struct({ name: Schema.String }) })),
  ),
  tool_choice: Schema.optional(Schema.Unknown),
});

type StreamRequest = typeof StreamRequest.Type;

interface ScriptedCall {
  readonly name: string;
  readonly input: unknown;
}

const sse = (chunk: unknown) => `data: ${JSON.stringify(chunk)}\n\n`;

const toolCallReply = (step: number, calls: ReadonlyArray<ScriptedCall>, costUsd = 0.25) =>
  new Response(
    Array.join(
      [
        ...Array.map(calls, ({ name, input }, index) =>
          sse({
            id: `gen-${step}`,
            model: STORY_FRONTIER_MODEL,
            provider: "OpenAI",
            choices: [
              {
                index: 0,
                delta: {
                  role: "assistant",
                  tool_calls: [
                    {
                      index,
                      id: `call_${step}_${index}`,
                      type: "function",
                      function: { name, arguments: JSON.stringify(input) },
                    },
                  ],
                },
              },
            ],
          }),
        ),
        sse({
          id: `gen-${step}`,
          choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
          usage: { prompt_tokens: 30, completion_tokens: 12, total_tokens: 42, cost: costUsd },
        }),
        "data: [DONE]\n\n",
      ],
      "",
    ),
    { headers: { "Content-Type": "text/event-stream" } },
  );

const scriptedStream = (reply: (request: StreamRequest, index: number) => Response) => {
  const requests: StreamRequest[] = [];

  const fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = Schema.decodeUnknownSync(StreamRequest)(
        await new Request(input, init).json(),
      );

      requests.push(request);

      return reply(request, requests.length - 1);
    },
    { preconnect: () => undefined },
  );

  return { requests, layer: OpenRouterModelsTest(fetch) };
};

const toolNames = (request: StreamRequest | undefined) =>
  Array.sort(
    Array.map(request?.tools ?? [], (offered) => offered.function.name),
    Order.string,
  );

const toolResults = (request: StreamRequest | undefined) =>
  Array.filterMap(request?.messages ?? [], ({ role, content }) =>
    role === "tool"
      ? Option.some(Schema.decodeUnknownSync(Schema.parseJson())(content))
      : Option.none(),
  );

const CLEAN_CONTEXT = passContext({ blocks: [titleBlock, block("n1", { region: "now" })] });

const CLEAN_UPDATE = submitted([rewriteNow(), addHistory()]);

const LAST_PASS_AT = utc("2026-10-20T09:00:00.000Z");

const built = (ctx: StoryPassContext): StoryPassBuilt => ({
  ctx,
  since: Option.some(LAST_PASS_AT),
  movedSources: 0,
  audienceLabel: "everyone in the workspace",
  lastActivityAt: NOW,
  labels: { people: new Map<string, string>(), gates: new Map<StoryGate, string>() },
  renderedBlocks: "n1 · now · everyone · writer · 7 words · The team picked the new pricing. [a1]",
  renderedGuidance: "",
  renderedEdits: "",
});

const submit = (update: unknown): ScriptedCall => ({
  name: STORY_WRITER_SUBMIT_TOOL,
  input: update,
});

const noChange: ScriptedCall = {
  name: STORY_WRITER_NO_CHANGE_TOOL,
  input: { reason: "nothing_new" },
};

const READ_AT = utc("2026-10-23T14:00:00.000Z");

const readFacts = (ref: string, gate: StoryGate | null): StoryReadFacts => ({
  kind: "message",
  provenance: { kind: "reply", ref, quote: null, ...(gate === null ? {} : { gate }) },
  gate,
  at: READ_AT,
  authorMemberId: "member_b",
  sourceKey: "conv:post_launch",
  phase: null,
});

const SEARCH_OUTPUT = {
  hasMore: false,
  results: [
    {
      kind: "reply",
      id: "reply_open",
      circle: { id: "team_public" },
      excerpt: "Bo moved the launch review to Monday.",
    },
    {
      kind: "reply",
      id: "reply_secret",
      circle: { id: "team_private" },
      excerpt: "The private circle wants to cancel the launch.",
    },
  ],
};

const SEARCH_FACTS = {
  ...EMPTY_READ_FACTS,
  circles: HashMap.fromIterable([
    ["team_public", null],
    ["team_private", CIRCLE_GATE],
  ]),
  messages: HashMap.fromIterable([
    ["reply_open", readFacts("reply_open", null)],
    ["reply_secret", readFacts("reply_secret", CIRCLE_GATE)],
  ]),
};

interface SearchToolsOptions {
  readonly registry: StoryEvidenceRegistry;
  readonly privateReads: Ref.Ref<boolean>;
  readonly discord: boolean;
}

const searchTools = ({ registry, privateReads, discord }: SearchToolsOptions): ToolSet => ({
  SearchReintersect: checkedReadTool({
    original: tool({
      description: "Search the workspace.",
      inputSchema: Schema.Struct({
        query: Schema.String.annotations({ description: "What to find." }),
      }),
      runtime: Runtime.defaultRuntime,
      execute: () => Effect.succeed(SEARCH_OUTPUT),
    }),
    prepare: citableSearchInput,
    check: ({ input, output }) =>
      applySearch({
        input,
        output,
        facts: SEARCH_FACTS,
        scope: { covered: (gate) => gate === null, registry },
      }).pipe(Effect.tap(() => Effect.when(Ref.set(privateReads, true), () => discord))),
    runPromise: Runtime.runPromise(Runtime.defaultRuntime),
  }),
});

const search: ScriptedCall = { name: "SearchReintersect", input: { query: "launch review" } };

interface RunScriptedOptions {
  readonly reply: (request: StreamRequest, index: number) => Response;
  readonly ctx?: StoryPassContext;
  readonly reads?: boolean;
  readonly privacy?: boolean;
  readonly discord?: boolean;
}

const runScripted = ({
  reply,
  ctx = CLEAN_CONTEXT,
  reads = false,
  privacy = false,
  discord = false,
}: RunScriptedOptions) =>
  Effect.gen(function* () {
    const log = yield* makeStoryTaskLogMemory;
    const openRouter = scriptedStream(reply);
    const registry = yield* makeStoryEvidenceRegistry(ctx.evidence);
    const privateReads = yield* Ref.make(false);

    const result = yield* runWriterLoop({
      organizationId: "org-1",
      built: built(ctx),
      registry,
      readTools: reads ? searchTools({ registry, privateReads, discord }) : {},
      privacy,
      privateReads,
    }).pipe(Effect.provide(Layer.mergeAll(log.layer, openRouter.layer, AiObservabilityDisabled)));
    const rows: ReadonlyArray<StoryTaskLogRow> = yield* log.rows;

    return { result, rows, requests: openRouter.requests };
  }).pipe(Effect.withConfigProvider(ConfigProvider.fromMap(new Map())));

describe("runWriterLoop", () => {
  it.effect("submits a gather-only pass through the terminal tools alone", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: (_, index) => toolCallReply(index, [submit(CLEAN_UPDATE)], 0.5),
      });

      expect(result.outcome).toStrictEqual(
        StoryWriterOutcome.Submitted({
          ops: CLEAN_UPDATE.ops,
          drops: [],
          problems: [],
          summary: CLEAN_UPDATE.summary,
        }),
      );
      expect(requests).toHaveLength(1);
      expect(toolNames(requests[0])).toStrictEqual([
        STORY_WRITER_NO_CHANGE_TOOL,
        STORY_WRITER_SUBMIT_TOOL,
      ]);
      expect(requests[0]?.tool_choice).toBe("required");
      expect(requests[0]?.model).toBe(STORY_FRONTIER_MODEL);
      expect(result).toMatchObject({
        costUsd: 0.5,
        steps: 1,
        toolCalls: 1,
        repaired: false,
        model: STORY_FRONTIER_MODEL,
        promptVersion: STORY_WRITER_PROMPT_VERSION,
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        organizationId: "org-1",
        storyId: "story_1",
        task: "write",
        model: STORY_FRONTIER_MODEL,
        promptVersion: STORY_WRITER_PROMPT_VERSION,
        outcome: "accepted",
        problems: [],
        costUsd: 0.5,
      });
      expect(Option.isSome(rows[0]?.input ?? Option.none())).toBe(true);
      expect(result.taskLogId).toStrictEqual(Option.some("task-log-1"));
    }),
  );

  it.effect("ends with NoChange", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* runScripted({
        reply: (_, index) => toolCallReply(index, [noChange]),
      });

      expect(result.outcome).toStrictEqual(StoryWriterOutcome.NoChange({ reason: "nothing_new" }));
      expect(rows[0]?.outcome).toBe("accepted");
    }),
  );

  it.effect("offers the read tools when they're given and sums the cost of every step", () =>
    Effect.gen(function* () {
      const cited = submitted([
        rewriteNow({
          paragraphs: [paragraph(sentence("Bo moved the launch review to Monday.", "e6"))],
        }),
      ]);
      const { result, rows, requests } = yield* runScripted({
        reads: true,
        reply: (_, index) =>
          index === 0
            ? toolCallReply(index, [search], 0.25)
            : toolCallReply(index, [submit(cited)], 0.5),
      });
      const [read] = toolResults(requests[1]);

      expect(toolNames(requests[0])).toStrictEqual([
        STORY_WRITER_NO_CHANGE_TOOL,
        "SearchReintersect",
        STORY_WRITER_SUBMIT_TOOL,
      ]);
      expect(read).toStrictEqual({
        hasMore: false,
        results: [{ ...SEARCH_OUTPUT.results[0], evidence: "e6" }],
      });
      expect(result.outcome).toStrictEqual(
        StoryWriterOutcome.Submitted({
          ops: cited.ops,
          drops: [],
          problems: [],
          summary: cited.summary,
        }),
      );
      expect(result.ctx.evidence.get("e6")).toMatchObject({
        key: "e6",
        provenance: { kind: "reply", ref: "reply_open" },
        excerpt: "Bo moved the launch review to Monday.",
      });
      expect(result).toMatchObject({ costUsd: 0.75, steps: 2, toolCalls: 2 });
      expect(rows[0]?.costUsd).toBe(0.75);
    }),
  );

  it.effect("never shows the model a record the pass doesn't cover", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* runScripted({
        reads: true,
        reply: (_, index) =>
          index === 0 ? toolCallReply(index, [search]) : toolCallReply(index, [noChange]),
      });

      expect(JSON.stringify(requests)).not.toContain("cancel the launch");
      expect(JSON.stringify(requests)).toContain("launch review to Monday");
      expect(
        Array.some(
          Array.fromIterable(result.ctx.evidence.values()),
          ({ provenance }) => provenance.ref === "reply_secret",
        ),
      ).toBe(false);
    }),
  );

  it.effect("spends one repair turn on problems, then accepts the fixed update", () =>
    Effect.gen(function* () {
      const broken = submitted([
        rewriteNow({ paragraphs: [paragraph(sentence("The launch moved to Friday.", "e99"))] }),
      ]);
      const { result, rows, requests } = yield* runScripted({
        reply: (_, index) => toolCallReply(index, [submit(index === 0 ? broken : CLEAN_UPDATE)]),
      });
      const [repair] = toolResults(requests[1]);

      expect(repair).toMatchObject({ accepted: false });
      expect(JSON.stringify(repair)).toContain("e99");
      expect(result.repaired).toBe(true);
      expect(result.outcome).toStrictEqual(
        StoryWriterOutcome.Submitted({
          ops: CLEAN_UPDATE.ops,
          drops: [],
          problems: [],
          summary: CLEAN_UPDATE.summary,
        }),
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]?.outcome).toBe("accepted");
    }),
  );

  it.effect("drops the ops that are still invalid after the repair", () =>
    Effect.gen(function* () {
      const uncited = addHistory({ sentences: [sentence("The launch moved to Friday.", "e99")] });
      const update = submitted([rewriteNow(), uncited]);
      const { result, rows, requests } = yield* runScripted({
        reply: (_, index) => toolCallReply(index, [submit(update)]),
      });

      expect(requests).toHaveLength(2);
      expect(result.repaired).toBe(true);
      const problems = StoryWriterOutcome.$is("Submitted")(result.outcome)
        ? Array.map(result.outcome.problems, ({ kind, opIndex }) => [opIndex, kind])
        : [];

      expect(result.outcome).toMatchObject({ _tag: "Submitted", ops: [rewriteNow()] });
      expect(problems).toStrictEqual([[1, "unknownCite"]]);
      expect(rows[0]?.outcome).toBe("problems");
    }),
  );

  it.effect("offers only the terminal tools from the forced step on", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* runScripted({
        reads: true,
        reply: (_, index) =>
          index < STORY_WRITER_TERMINAL_FROM_STEP
            ? toolCallReply(index, [search])
            : toolCallReply(index, [noChange]),
      });

      expect(requests).toHaveLength(STORY_WRITER_TERMINAL_FROM_STEP + 1);
      expect(toolNames(requests[STORY_WRITER_TERMINAL_FROM_STEP - 1])).toContain(
        "SearchReintersect",
      );
      expect(toolNames(requests[STORY_WRITER_TERMINAL_FROM_STEP])).toStrictEqual([
        STORY_WRITER_NO_CHANGE_TOOL,
        STORY_WRITER_SUBMIT_TOOL,
      ]);
      expect(requests[STORY_WRITER_TERMINAL_FROM_STEP]?.tool_choice).toBe("required");
      expect(result.outcome).toStrictEqual(StoryWriterOutcome.NoChange({ reason: "nothing_new" }));
    }),
  );

  it.effect("stops at the step cap and fails without an outcome", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reads: true,
        reply: (_, index) => toolCallReply(index, [search]),
      });

      expect(requests).toHaveLength(STORY_WRITER_MAX_STEPS);
      expect(result.outcome).toStrictEqual(StoryWriterOutcome.Failed({ reason: "noOutcome" }));
      expect(rows[0]?.outcome).toBe("malformed");
    }),
  );

  it.effect("falls back to the route's fallback model when the primary is unavailable", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: (_, index) =>
          index === 0 ? openRouterError(404) : toolCallReply(index, [submit(CLEAN_UPDATE)]),
      });

      expect(Array.map(requests, ({ model }) => model)).toStrictEqual([
        STORY_FRONTIER_MODEL,
        STORY_CROSS_PROVIDER_MODEL,
      ]);
      expect(result.model).toBe(STORY_CROSS_PROVIDER_MODEL);
      expect(result.outcome._tag).toBe("Submitted");
      expect(Array.map(rows, ({ model, outcome }) => [model, outcome])).toStrictEqual([
        [STORY_FRONTIER_MODEL, "unavailable"],
        [STORY_CROSS_PROVIDER_MODEL, "accepted"],
      ]);
      expect(result.taskLogId).toStrictEqual(Option.some("task-log-2"));
    }),
  );

  it.effect("fails as rejected without a fallback when the request is refused", () =>
    Effect.gen(function* () {
      const { result, rows, requests } = yield* runScripted({
        reply: () => openRouterError(400),
      });

      expect(requests).toHaveLength(1);
      expect(result.outcome).toStrictEqual(StoryWriterOutcome.Failed({ reason: "rejected" }));
      expect(rows[0]?.outcome).toBe("rejected");
    }),
  );

  it.effect("keeps the log private once a read shows Discord content", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* runScripted({
        reads: true,
        discord: true,
        reply: (_, index) =>
          index === 0 ? toolCallReply(index, [search]) : toolCallReply(index, [noChange]),
      });

      expect(result.outcome._tag).toBe("NoChange");
      expect(rows[0]?.input).toStrictEqual(Option.none());
      expect(rows[0]?.output).toStrictEqual(Option.none());
    }),
  );

  it.effect("logs a pass that reads nothing from Discord in the open", () =>
    Effect.gen(function* () {
      const { rows } = yield* runScripted({
        reads: true,
        reply: (_, index) =>
          index === 0 ? toolCallReply(index, [search]) : toolCallReply(index, [noChange]),
      });

      expect(Option.isSome(rows[0]?.input ?? Option.none())).toBe(true);
      expect(Option.isSome(rows[0]?.output ?? Option.none())).toBe(true);
    }),
  );

  it.effect("keeps prompts and outputs out of the log for a private pass", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* runScripted({
        privacy: true,
        reply: (_, index) => toolCallReply(index, [submit(CLEAN_UPDATE)]),
      });

      expect(result.outcome._tag).toBe("Submitted");
      expect(rows[0]?.input).toStrictEqual(Option.none());
      expect(rows[0]?.output).toStrictEqual(Option.none());
    }),
  );

  it.effect.each([{ status: 401 }, { status: 402 }])(
    "fails a $status as unavailable so the job retries, without the fallback, and logs it",
    ({ status }) =>
      Effect.gen(function* () {
        const { result, rows, requests } = yield* runScripted({
          reply: () => openRouterError(status),
        });

        expect(requests).toHaveLength(1);
        expect(result.outcome).toStrictEqual(StoryWriterOutcome.Failed({ reason: "unavailable" }));
        expect(rows).toHaveLength(1);
        expect(rows[0]?.outcome).toBe("unavailable");
        expect(rows[0]?.problems).toStrictEqual([`Model unavailable (${status})`]);
      }),
  );

  it.effect("logs a private pass's problems as codes and counts, never the model's text", () =>
    Effect.gen(function* () {
      const uncited = addHistory({ sentences: [sentence("The launch moved to Friday.", "e99")] });
      const { rows } = yield* runScripted({
        privacy: true,
        reply: (_, index) => toolCallReply(index, [submit(submitted([rewriteNow(), uncited]))]),
      });

      expect(rows[0]?.outcome).toBe("problems");
      expect(Array.every(rows[0]?.problems ?? [], (problem) => /^\w+: \d+$/.test(problem))).toBe(
        true,
      );
      expect(JSON.stringify(rows[0]?.problems)).not.toContain("e99");
    }),
  );

  it.effect("logs an open pass's problems in full", () =>
    Effect.gen(function* () {
      const uncited = addHistory({ sentences: [sentence("The launch moved to Friday.", "e99")] });
      const { rows } = yield* runScripted({
        reply: (_, index) => toolCallReply(index, [submit(submitted([rewriteNow(), uncited]))]),
      });

      expect(JSON.stringify(rows[0]?.problems)).toContain("e99");
    }),
  );
});
