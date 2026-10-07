import type {
  TranscriptChainSegment,
  TranscriptFold,
  TranscriptPart,
  TranscriptTiming,
} from "./types.ts";
import { describe, expect, it } from "vitest";
import {
  ASSISTANT_VARIANTS,
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
  pendingChoiceMessage,
  pendingConnectMessage,
} from "#agentFixtures/index";
import { summarizeChain } from "./chainSummary.ts";
import { foldAssistantTranscript } from "./fold.ts";

interface DashboardPart {
  type: string;
  state?: string;
  input?: { tools?: ({ tool_slug?: string | null } | null | undefined)[] };
  output?: { outcome?: string; toolkitSlug?: string; answers?: unknown[] };
}

interface DashboardChain {
  segment: TranscriptChainSegment;
  parts: DashboardPart[];
}

interface TimedCase {
  name: string;
  parts: TranscriptPart[];
  timing?: TranscriptTiming;
}

const parts = (...values: unknown[]) => values as TranscriptPart[];

const dashboardToolSlugs = (chainParts: DashboardPart[]) =>
  chainParts.flatMap((part) => {
    if (part.type !== "tool-ExecuteConnectorTools" || part.state === "input-streaming") return [];

    return (part.input?.tools ?? []).flatMap((tool) =>
      tool?.tool_slug === undefined || tool.tool_slug === null ? [] : [tool.tool_slug],
    );
  });

const dashboardConnectedSlugs = (chainParts: DashboardPart[]) => [
  ...new Set(
    chainParts.flatMap((part) =>
      part.type === "tool-createConnection" &&
      part.state === "output-available" &&
      part.output?.outcome === "connected"
        ? [part.output.toolkitSlug ?? ""]
        : [],
    ),
  ),
];

const dashboardQuestionCount = (chainParts: DashboardPart[]) =>
  chainParts.reduce(
    (total, part) =>
      part.type === "tool-multiChoice" && part.state === "output-available"
        ? total + (part.output?.answers?.length ?? 0)
        : total,
    0,
  );

const dashboardDurationMs = (segment: TranscriptChainSegment, timing?: TranscriptTiming) => {
  const steps =
    timing === undefined
      ? []
      : timing.steps.slice(segment.firstStepIndex, segment.lastStepIndex + 1);
  const closedMs = steps.reduce(
    (total, step) => total + Math.max(0, (step.finishedAt ?? step.startedAt) - step.startedAt),
    0,
  );

  if (closedMs > 0) return closedMs;
  if (segment.startedAt === undefined || timing?.finishedAt === undefined) return;

  return Math.max(0, timing.finishedAt - segment.startedAt);
};

const dashboardChains = (transcript: TranscriptFold) => {
  const chains: DashboardChain[] = transcript.segments.flatMap((segment) =>
    segment.kind === "chain"
      ? [
          {
            segment,
            parts: transcript.items
              .filter(({ hidden, segmentAnchor }) => !hidden && segmentAnchor === segment.anchor)
              .map(({ part, displayPart }) => (displayPart ?? part) as DashboardPart),
          },
        ]
      : [],
  );
  const last = chains.at(-1);

  return last !== undefined && last.parts.length === 0 ? chains.slice(0, -1) : chains;
};

const dashboardFacts = (
  { segment, parts: chainParts }: DashboardChain,
  timing?: TranscriptTiming,
) => {
  const toolSlugs = dashboardToolSlugs(chainParts);
  const measuredMs = dashboardDurationMs(segment, timing) ?? 0;

  return {
    complete: segment.complete,
    durationMs: measuredMs > 0 ? measuredMs : undefined,
    toolCalls: [...new Set(toolSlugs)].map((slug) => ({
      slug,
      count: toolSlugs.filter((called) => called === slug).length,
    })),
    connectedSlugs: dashboardConnectedSlugs(chainParts),
    questionCount: dashboardQuestionCount(chainParts),
  };
};

const execute = (toolCallId: string, slugs: (string | null | undefined)[]) => ({
  type: "tool-ExecuteConnectorTools",
  toolCallId,
  state: "output-available",
  input: { tools: slugs.map((tool_slug) => (tool_slug === null ? null : { tool_slug })) },
  output: { successful: true, error: null, data: { results: [] } },
});

const connection = (toolCallId: string, toolkitSlug: string, outcome: string) => ({
  type: "tool-createConnection",
  toolCallId,
  state: "output-available",
  input: { toolkitSlug, purpose: "read your issues" },
  output: { toolkitSlug, outcome },
});

const answered = (toolCallId: string, count: number) => ({
  type: "tool-multiChoice",
  toolCallId,
  state: "output-available",
  input: { questions: [] },
  output: {
    answers: Array.from({ length: count }, (_unused, index) => ({
      question: `Question ${index}`,
      selected: "skipped",
    })),
  },
});

const APP_CHAINS = parts(
  { type: "step-start", startedAt: 1000 },
  execute("x1", ["LINEAR_LIST_ISSUES", "GMAIL_SEND_EMAIL", "LINEAR_LIST_ISSUES"]),
  connection("c1", "linear", "connected"),
  { type: "step-start", startedAt: 5000 },
  execute("x2", ["SLACK_SEND_MESSAGE", "LINEAR_LIST_ISSUES", "GMAIL_SEND_EMAIL"]),
  {
    type: "tool-ExecuteConnectorTools",
    toolCallId: "x3",
    state: "input-streaming",
    input: { tools: [{ tool_slug: "NOTION_CREATE_PAGE" }] },
  },
  connection("c2", "linear", "connected"),
  connection("c3", "gmail", "alreadyConnected"),
  connection("c4", "slack", "connected"),
  answered("q1", 4),
  { type: "text", state: "done", text: "Done with the first pass." },
  { type: "step-start", startedAt: 9000 },
  answered("q2", 1),
  {
    type: "tool-multiChoice",
    toolCallId: "q3",
    state: "input-available",
    input: { questions: [{ title: "Which?", replies: [] }] },
  },
  execute("x4", [null, undefined, "SLACK_SEND_MESSAGE"]),
);

const APP_CHAINS_TIMING: TranscriptTiming = {
  startedAt: 1000,
  finishedAt: 12_000,
  steps: [
    { startedAt: 1000, finishedAt: 4000 },
    { startedAt: 5000, finishedAt: 8000 },
    { startedAt: 9000, finishedAt: 9000 },
  ],
};

const CODING_STEPS = 50;

const CODING_BASE_MS = Date.UTC(2026, 0, 3, 9);

const CODING_TURN_TIMING: TranscriptTiming = {
  startedAt: CODING_BASE_MS,
  finishedAt: CODING_BASE_MS + CODING_STEPS * 6000,
  steps: Array.from({ length: CODING_STEPS }, (_unused, step) => ({
    startedAt: CODING_BASE_MS + step * 6000,
    finishedAt: CODING_BASE_MS + step * 6000 + 2000 + ((step * 37) % 3000),
  })),
};

const CODING_TURN = parts(
  ...CODING_TURN_TIMING.steps.flatMap(({ startedAt }, step) => [
    { type: "step-start", startedAt },
    { type: "reasoning", state: "done", text: `**Step ${step}**\n\nBody.` },
    ...(step > 0 && step % 8 === 0
      ? [{ type: "text", state: "done", text: `Progress ${step}.` }]
      : []),
    {
      type: "tool-ReadFile",
      toolCallId: `read-${step}`,
      state: "output-available",
      input: { path: `src/file${step}.ts` },
      output: { path: `src/file${step}.ts`, content: "", totalLines: 1, truncated: false },
    },
  ]),
  { type: "text", state: "done", text: "All done." },
);

const harnessTool = (type: string, toolCallId: string, input: unknown) => ({
  type,
  toolCallId,
  state: "output-available",
  input,
  output: {},
  providerExecuted: true,
});

const RESEARCH_TURN = parts(
  { type: "step-start", startedAt: 1000 },
  harnessTool("tool-webSearch", "search-1", { query: "sandbox network policy" }),
  harnessTool("tool-Agent", "agent-1", { description: "Read the docs", subagent_type: "Explore" }),
  harnessTool("tool-TaskOutput", "output-1", { task_id: "agent-1" }),
  execute("x1", ["COMPOSIO_SEARCH_WEB"]),
  { type: "text", state: "done", text: "Found the policy." },
  { type: "step-start", startedAt: 4000 },
  harnessTool("tool-webSearch", "search-2", { query: "sandbox credentials" }),
  {
    type: "tool-webSearch",
    toolCallId: "search-3",
    state: "input-streaming",
    input: { query: "sandbox egress" },
    providerExecuted: true,
  },
  harnessTool("tool-Task", "task-1", { description: "Check the egress rules" }),
);

const HARNESS_CASES: TimedCase[] = [
  { name: "harness.claudeTurn", parts: parts(...HARNESS_CLAUDE_TURN_PARTS) },
  { name: "harness.codexTurn", parts: parts(...HARNESS_CODEX_TURN_PARTS) },
  { name: "harness.claudeActivity", parts: parts(...HARNESS_CLAUDE_ACTIVITY_PARTS) },
  { name: "harness.research", parts: RESEARCH_TURN },
];

const GOLDEN_LIKE = {
  stepSpans: parts(
    { type: "step-start" },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "step-start" },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
    { type: "text", state: "done", text: "Found it." },
    { type: "step-start" },
    { type: "tool-ConnectorWorkbench", state: "input-streaming", toolCallId: "wb-1" },
  ),
  laterStepTimestamp: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "reasoning", state: "done", text: "**Planning**" },
    { type: "step-start", startedAt: 4000 },
    { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
  ),
  plainAnswer: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Straight to the answer." },
  ),
  hiddenToolsAfterText: parts(
    { type: "step-start", startedAt: 1000 },
    { type: "text", state: "done", text: "Checking the build." },
    { type: "tool-CheckCommand", state: "output-available", toolCallId: "check", output: {} },
    { type: "step-start", startedAt: 4000 },
    {
      type: "tool-ReadFile",
      state: "input-available",
      toolCallId: "file",
      input: { path: "src/index.ts" },
    },
  ),
};

const stepTiming = (messageParts: readonly TranscriptPart[]) => {
  const steps = messageParts
    .filter(({ type }) => type === "step-start")
    .map((_part, step) => ({ startedAt: 1000 + step * 3000, finishedAt: 3000 + step * 3000 }));

  return { startedAt: 1000, finishedAt: 1000 + steps.length * 3000, steps };
};

const timingOf = (message: unknown) =>
  (message as { metadata?: { timing?: TranscriptTiming } }).metadata?.timing;

const CASES: TimedCase[] = [
  ...ASSISTANT_VARIANTS.map(({ name, message }) => ({
    name,
    parts: parts(...message.parts),
    timing: timingOf(message),
  })),
  {
    name: "pendingChoice",
    parts: parts(...pendingChoiceMessage().parts),
    timing: timingOf(pendingChoiceMessage()),
  },
  {
    name: "pendingConnect",
    parts: parts(...pendingConnectMessage().parts),
    timing: timingOf(pendingConnectMessage()),
  },
  ...Object.entries(GOLDEN_LIKE).flatMap(([name, messageParts]) => [
    { name, parts: messageParts },
    { name: `${name}Timed`, parts: messageParts, timing: stepTiming(messageParts) },
  ]),
  { name: "appChains", parts: APP_CHAINS, timing: APP_CHAINS_TIMING },
  { name: "appChainsUntimed", parts: APP_CHAINS },
  { name: "codingTurn", parts: CODING_TURN, timing: CODING_TURN_TIMING },
  ...HARNESS_CASES,
];

const summariesOf = ({ parts: messageParts, timing }: TimedCase) => {
  const transcript = foldAssistantTranscript(messageParts);

  return dashboardChains(transcript).map(({ segment }, chainOrdinal) =>
    summarizeChain({ segment, items: transcript.items, timing, chainOrdinal }),
  );
};

describe("summarizeChain", () => {
  it("counts connected-app calls per slug in the order the header lists them", () => {
    const [first, second] = summariesOf({
      name: "appChains",
      parts: APP_CHAINS,
      timing: APP_CHAINS_TIMING,
    });

    expect(first?.toolCalls).toStrictEqual([
      { slug: "LINEAR_LIST_ISSUES", count: 3 },
      { slug: "GMAIL_SEND_EMAIL", count: 2 },
      { slug: "SLACK_SEND_MESSAGE", count: 1 },
    ]);
    expect(second?.toolCalls).toStrictEqual([{ slug: "SLACK_SEND_MESSAGE", count: 1 }]);
  });

  it("lists each newly connected app once and sums answered questions", () => {
    const [first, second] = summariesOf({
      name: "appChains",
      parts: APP_CHAINS,
      timing: APP_CHAINS_TIMING,
    });

    expect(first).toMatchObject({ connectedSlugs: ["linear", "slack"], questionCount: 4 });
    expect(second).toMatchObject({ connectedSlugs: [], questionCount: 1 });
  });

  it("describes each chain's span, timing and visible item count", () => {
    expect(
      summariesOf({ name: "appChains", parts: APP_CHAINS, timing: APP_CHAINS_TIMING }),
    ).toStrictEqual([
      {
        complete: true,
        startedAt: 1000,
        finishedAt: 8000,
        durationMs: 6000,
        firstStepIndex: 0,
        lastStepIndex: 1,
        chainOrdinal: 0,
        itemCount: 8,
        toolCalls: [
          { slug: "LINEAR_LIST_ISSUES", count: 3 },
          { slug: "GMAIL_SEND_EMAIL", count: 2 },
          { slug: "SLACK_SEND_MESSAGE", count: 1 },
        ],
        connectedSlugs: ["linear", "slack"],
        questionCount: 4,
      },
      {
        complete: false,
        startedAt: 9000,
        finishedAt: 12_000,
        durationMs: 3000,
        firstStepIndex: 2,
        lastStepIndex: 2,
        chainOrdinal: 1,
        itemCount: 3,
        toolCalls: [{ slug: "SLACK_SEND_MESSAGE", count: 1 }],
        connectedSlugs: [],
        questionCount: 1,
      },
    ]);
  });

  it("leaves the duration and end out when there is no timing", () => {
    const [first] = summariesOf({ name: "appChainsUntimed", parts: APP_CHAINS });

    expect(first).toMatchObject({ startedAt: 1000 });
    expect(first).not.toHaveProperty("durationMs");
    expect(first).not.toHaveProperty("finishedAt");
  });

  it("leaves the end out while the chain's last step is still open", () => {
    const transcript = foldAssistantTranscript(APP_CHAINS.slice(0, 5));
    const [segment] = transcript.segments;
    const summary =
      segment?.kind === "chain"
        ? summarizeChain({
            segment,
            items: transcript.items,
            timing: {
              startedAt: 1000,
              steps: [
                { startedAt: 1000, finishedAt: 4000 },
                { startedAt: 5000, finishedAt: 5000 },
              ],
            },
            chainOrdinal: 0,
          })
        : undefined;

    expect(summary).toMatchObject({ complete: false, startedAt: 1000, durationMs: 3000 });
    expect(summary).not.toHaveProperty("finishedAt");
  });

  it("counts only its own visible items when handed every item of the message", () => {
    const transcript = foldAssistantTranscript(APP_CHAINS);
    const chains = transcript.segments.filter(
      (segment): segment is TranscriptChainSegment => segment.kind === "chain",
    );

    expect(
      chains.map(
        (segment, chainOrdinal) =>
          summarizeChain({ segment, items: transcript.items, timing: undefined, chainOrdinal })
            .itemCount,
      ),
    ).toStrictEqual([8, 3]);
  });
});

describe("summarizeChain over harness turns", () => {
  it("counts each chain's visible subagent and native web search calls", () => {
    expect(summariesOf({ name: "harness.research", parts: RESEARCH_TURN })).toStrictEqual([
      {
        complete: true,
        startedAt: 1000,
        firstStepIndex: 0,
        lastStepIndex: 0,
        chainOrdinal: 0,
        itemCount: 3,
        toolCalls: [{ slug: "COMPOSIO_SEARCH_WEB", count: 1 }],
        connectedSlugs: [],
        questionCount: 0,
        subagentCount: 1,
        webSearchCount: 1,
      },
      {
        complete: false,
        startedAt: 4000,
        firstStepIndex: 1,
        lastStepIndex: 1,
        chainOrdinal: 1,
        itemCount: 3,
        toolCalls: [],
        connectedSlugs: [],
        questionCount: 0,
        subagentCount: 1,
        webSearchCount: 2,
      },
    ]);
  });

  it("counts the subagent of a chain that holds only harness steps", () => {
    const [summary, ...rest] = summariesOf({
      name: "harness.claudeActivity",
      parts: parts(...HARNESS_CLAUDE_ACTIVITY_PARTS),
    });

    expect(rest).toStrictEqual([]);
    expect(summary).toMatchObject({ itemCount: 2, subagentCount: 1 });
    expect(summary).not.toHaveProperty("webSearchCount");
  });

  it("counts Codex's Agent spawns like Claude's and leaves its messaging tools out", () => {
    const [summary] = summariesOf({
      name: "harness.codexSubagents",
      parts: parts(
        { type: "step-start" },
        ...["exec-1", "exec-2"].map((toolCallId) => ({
          type: "tool-Agent",
          toolCallId,
          state: "output-available",
          providerExecuted: true,
          input: { description: "Reply pong", prompt: "Reply pong", reasoningEffort: "medium" },
          output: { status: "async_launched", isAsync: true, agentId: `thread-${toolCallId}` },
        })),
        {
          type: "tool-send_input",
          toolCallId: "exec-3",
          state: "output-available",
          providerExecuted: true,
          input: { target: "thread-exec-1", message: "Now reply ping" },
          output: { agents: [{ agentId: "thread-exec-1", status: "completed" }] },
        },
        {
          type: "tool-wait_agent",
          toolCallId: "exec-4",
          state: "output-available",
          providerExecuted: true,
          input: { targets: ["thread-exec-1"] },
          output: { timedOut: false, agents: [{ agentId: "thread-exec-1", status: "completed" }] },
        },
      ),
    });

    expect(summary).toMatchObject({ itemCount: 4, subagentCount: 2 });
  });

  it.each([
    { name: "harness.claudeTurn", parts: parts(...HARNESS_CLAUDE_TURN_PARTS), chains: 3 },
    { name: "harness.codexTurn", parts: parts(...HARNESS_CODEX_TURN_PARTS), chains: 1 },
  ])("leaves both counts off $name's chains, which ran neither", (timedCase) => {
    const summaries = summariesOf(timedCase);

    expect(summaries).toHaveLength(timedCase.chains);
    expect(
      summaries.filter((summary) => "subagentCount" in summary || "webSearchCount" in summary),
    ).toStrictEqual([]);
  });
});

describe("chain summary parity with the dashboard header", () => {
  it.each(CASES)("matches today's collapsed header facts for $name", (timedCase) => {
    const transcript = foldAssistantTranscript(timedCase.parts);
    const expected = dashboardChains(transcript).map((chain, chainOrdinal) => ({
      ...dashboardFacts(chain, timedCase.timing),
      chainOrdinal,
      firstStepIndex: chain.segment.firstStepIndex,
      lastStepIndex: chain.segment.lastStepIndex,
      itemCount: chain.parts.length,
    }));

    expect(
      summariesOf(timedCase).map(
        ({
          complete,
          durationMs,
          toolCalls,
          connectedSlugs,
          questionCount,
          chainOrdinal,
          firstStepIndex,
          lastStepIndex,
          itemCount,
        }) => ({
          complete,
          durationMs,
          toolCalls,
          connectedSlugs,
          questionCount,
          chainOrdinal,
          firstStepIndex,
          lastStepIndex,
          itemCount,
        }),
      ),
    ).toStrictEqual(expected);
  });

  it("covers chains with apps, connections, questions and durations across the cases", () => {
    const summaries = CASES.flatMap(summariesOf);

    expect(summaries.some(({ toolCalls }) => toolCalls.length > 1)).toBe(true);
    expect(summaries.some(({ connectedSlugs }) => connectedSlugs.length > 0)).toBe(true);
    expect(summaries.some(({ questionCount }) => questionCount > 0)).toBe(true);
    expect(summaries.some(({ durationMs }) => durationMs !== undefined)).toBe(true);
    expect(summaries.some(({ durationMs }) => durationMs === undefined)).toBe(true);
    expect(
      summariesOf({ name: "codingTurn", parts: CODING_TURN, timing: CODING_TURN_TIMING }),
    ).toHaveLength(7);
  });

  it.each(CASES)("keeps the $name summaries plain data", (timedCase) => {
    const summaries = summariesOf(timedCase);

    expect(JSON.parse(JSON.stringify(summaries))).toStrictEqual(summaries);
  });
});
