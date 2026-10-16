import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type {
  TranscriptLatestActivity,
  TranscriptPart,
  TranscriptPendingClientTool,
  TranscriptSummary,
} from "@reintersect/database/agentTranscript";
import { m } from "@reintersect/copy/messages";
import { projectItemPreview } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "vitest";
import {
  getPendingConnectionSlug,
  getPendingConnector,
} from "$lib/components/agents/integrations/connectionActivity";
import { getBlockedLine, getRunDurationMs, getRunFacts, getRunningLine } from "./runActivity";

const message = (parts: unknown[], timing?: unknown) =>
  ({
    id: "assistant-1",
    role: "assistant",
    parts,
    ...(timing === undefined ? {} : { metadata: { timing } }),
  }) as unknown as AgentUIMessage;

const multiExecute = (slugs: string[]) => ({
  type: "tool-ExecuteConnectorTools",
  toolCallId: `mx-${slugs.join("-")}`,
  state: "output-available",
  input: { tools: slugs.map((tool_slug) => ({ tool_slug, arguments: {} })) },
  output: { results: [] },
});

const reasoning = (text: string, state: "streaming" | "done") => ({
  type: "reasoning",
  text,
  state,
});

const progress = (update: string) => ({
  type: "tool-ReportProgress",
  toolCallId: "up-1",
  state: "output-available",
  input: { update },
  output: { acknowledged: true },
});

const summary = (overrides: Partial<TranscriptSummary> = {}): TranscriptSummary => ({
  partCount: 4,
  stepCount: 2,
  lastSegment: null,
  chainCount: 1,
  pendingClientTools: [],
  outcome: null,
  latestProgress: null,
  latestActivity: null,
  citations: [],
  inlineAttachmentIds: [],
  fileChangeFingerprints: [],
  facts: { toolCalls: [], connectedSlugs: [], questionCount: 0 },
  lastText: null,
  ...overrides,
});

const segment = (kind: "chain" | "update" | "text", anchor: number) => ({
  anchor,
  kind,
  complete: true,
  firstStepIndex: 0,
  lastStepIndex: 0,
  summary: null,
});

const latestActivity = (part: unknown, partIndex: number) => ({
  partIndex,
  preview: projectItemPreview({
    partIndex,
    stepIndex: 0,
    segmentAnchor: partIndex,
    hidden: false,
    part: part as TranscriptPart,
  }) as TranscriptLatestActivity["preview"],
});

const harnessPart = (type: string, fields: Record<string, unknown>) => ({
  type,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const subagent = (toolCallId: string) =>
  harnessPart("tool-Agent", {
    toolCallId,
    input: { description: "Count files", prompt: "Count the files." },
    output: { status: "completed", content: [{ type: "text", text: "4" }] },
  });

const webSearch = harnessPart("tool-webSearch", {
  toolCallId: "search-1",
  input: { query: "svelte 5 runes" },
  output: { results: [] },
});

const codexShell = harnessPart("tool-bash", {
  toolCallId: "call-1",
  input: { command: "/bin/bash -lc 'pnpm test'" },
  output: { exitCode: 0, output: "ok\n", status: "completed" },
});

const TODOS = [
  { content: "Read the retry helper", status: "completed", activeForm: "Reading the retry helper" },
  { content: "Add jitter", status: "in_progress", activeForm: "Adding jitter" },
  { content: "Run the tests", status: "pending", activeForm: "Running the tests" },
];

describe("getRunFacts", () => {
  it("aggregates tool calls across every chain part of the live message", () => {
    const facts = getRunFacts({
      summary: summary({
        facts: {
          toolCalls: [{ slug: "GMAIL_SEND", count: 9 }],
          connectedSlugs: [],
          questionCount: 0,
        },
      }),
      message: message([
        { type: "step-start" },
        reasoning("**Plan**\nLook things up", "done"),
        multiExecute(["LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES"]),
        { type: "text", text: "Half way", state: "done" },
        { type: "step-start" },
        multiExecute(["LINEAR_CREATE_ISSUE"]),
        {
          type: "tool-multiChoice",
          toolCallId: "ask-1",
          state: "output-available",
          input: { questions: [] },
          output: { answers: [{ question: "Which?", selected: "reply", reply: "A" }] },
        },
        {
          type: "tool-createConnection",
          toolCallId: "cc-1",
          state: "output-available",
          input: { toolkitSlug: "gmail" },
          output: { outcome: "connected", toolkitSlug: "gmail" },
        },
      ]),
      conversationType: "reintersect",
    });

    expect(facts).toStrictEqual({
      totalCalls: 3,
      toolSlugs: ["LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES", "LINEAR_CREATE_ISSUE"],
      connectedSlugs: ["gmail"],
      questionCount: 1,
      subagentCount: 0,
      webSearchCalls: 0,
    });
  });

  it("reads the persisted facts once nothing is streaming", () => {
    expect(
      getRunFacts({
        message: message([]),
        summary: summary({
          facts: {
            toolCalls: [
              { slug: "LINEAR_CREATE_ISSUE", count: 2 },
              { slug: "LINEAR_LIST_ISSUES", count: 1 },
            ],
            connectedSlugs: ["gmail"],
            questionCount: 1,
          },
        }),
        conversationType: "reintersect",
      }),
    ).toStrictEqual({
      totalCalls: 3,
      toolSlugs: ["LINEAR_CREATE_ISSUE", "LINEAR_CREATE_ISSUE", "LINEAR_LIST_ISSUES"],
      connectedSlugs: ["gmail"],
      questionCount: 1,
      subagentCount: 0,
      webSearchCalls: 0,
    });
  });

  it("is empty without a message or a summary", () => {
    expect(
      getRunFacts({ message: undefined, summary: undefined, conversationType: "reintersect" }),
    ).toStrictEqual({
      totalCalls: 0,
      toolSlugs: [],
      connectedSlugs: [],
      questionCount: 0,
      subagentCount: 0,
      webSearchCalls: 0,
    });
  });

  it("counts a Claude Code run's subagents and web searches from the live stream", () => {
    expect(
      getRunFacts({
        message: message([
          { type: "step-start" },
          subagent("agent-1"),
          subagent("agent-2"),
          webSearch,
        ]),
        summary: undefined,
        conversationType: "claudeCode",
      }),
    ).toMatchObject({ subagentCount: 2, webSearchCalls: 1 });
  });

  it("reads a Claude Code run's persisted subagent and web search counts", () => {
    expect(
      getRunFacts({
        message: undefined,
        summary: summary({
          facts: {
            toolCalls: [],
            connectedSlugs: [],
            questionCount: 0,
            subagentCount: 2,
            webSearchCount: 3,
          },
        }),
        conversationType: "claudeCode",
      }),
    ).toMatchObject({ subagentCount: 2, webSearchCalls: 3 });
  });

  it("keeps a Codex run's own tools out of the connected-app facts", () => {
    expect(
      getRunFacts({
        message: message([{ type: "step-start" }, codexShell]),
        summary: undefined,
        conversationType: "codex",
      }),
    ).toStrictEqual({
      totalCalls: 0,
      toolSlugs: [],
      connectedSlugs: [],
      questionCount: 0,
      subagentCount: 0,
      webSearchCalls: 0,
    });
  });
});

describe("getRunningLine from the live stream", () => {
  const options = {
    entries: [],
    metadataReady: false,
    summary: undefined,
    conversationType: "reintersect" as const,
  };

  it.each([
    undefined,
    {},
    { result: { fileName: "screenshot.png" }, images: ["/sandbox/screenshot.png"] },
    { range: { rows: {} } },
  ])("renders an incomplete asset result from live and persisted activity", (output) => {
    const part = {
      type: "tool-ViewAsset",
      state: "output-available",
      toolCallId: "view-partial",
      input: { assetId: "asset-1" },
      output,
    };

    expect(getRunningLine({ ...options, message: message([part]) })).toBe("Viewed an attachment.");
    expect(
      getRunningLine({
        ...options,
        message: undefined,
        summary: summary({ latestActivity: latestActivity(part, 0) }),
      }),
    ).toBe("Viewed an attachment.");
  });

  it("describes the newest chain part once its reasoning is done", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "done"),
      ]),
    });

    expect(line).toBe("Thought about the retry ladder.");
  });

  it("says nothing about a step that is still running", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "streaming"),
      ]),
    });

    expect(line).toBeUndefined();
  });

  it("keeps describing the last finished step while the next one runs", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        reasoning("**The retry ladder**\nBounded backoff", "done"),
        reasoning("**Rate limits**\nToken bucket", "streaming"),
      ]),
    });

    expect(line).toBe("Thought about the retry ladder.");
  });

  it("ignores a trailing text part so the caller falls back to the working line", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([
          { type: "step-start" },
          { type: "text", text: "Hello", state: "streaming" },
        ]),
      }),
    ).toBeUndefined();
    expect(getRunningLine({ ...options, message: undefined })).toBeUndefined();
  });

  it("describes a tool call with the providers it was given", () => {
    const line = getRunningLine({
      summary: undefined,
      message: message([{ type: "step-start" }, multiExecute(["LINEAR_CREATE_ISSUE"])]),
      conversationType: "reintersect",
      entries: [
        {
          toolSlug: "LINEAR_CREATE_ISSUE",
          metadata: { toolkitSlug: "linear", name: "Linear" },
        },
      ],
      metadataReady: true,
    });

    expect(line).toContain("Linear");
  });

  it("shows coding-tool progress in an Execute run card", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        {
          type: "tool-OpenRepository",
          toolCallId: "open-1",
          state: "output-available",
          input: { repositoryId: "repository-1" },
          output: {
            repositoryId: "repository-1",
            fullName: "reintersect/reintersect",
            defaultBranch: "dev",
            branch: "reintersect/add-agent-coding",
            workDir: "/reintersect/sandbox/repositories/reintersect-reintersect",
          },
        },
      ]),
    });

    expect(line).toBe("Opened reintersect/reintersect.");
  });

  it("still describes a retired CaptureScreenshot step from a saved run", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        {
          type: "tool-CaptureScreenshot",
          toolCallId: "capture-1",
          state: "output-available",
          input: { url: "https://preview-5173.example.test/agents" },
          output: {
            files: [
              {
                name: "agents",
                attachmentId: "attachment-1",
                fileName: "agents.png",
                mimeType: "image/png",
                fileSize: 2048,
              },
            ],
          },
        },
      ]),
    });

    expect(line).toBe("Captured a screenshot.");
  });

  it("describes a browser step in an Execute run card", () => {
    const line = getRunningLine({
      ...options,
      message: message([
        { type: "step-start" },
        {
          type: "tool-BrowserClick",
          toolCallId: "click-1",
          state: "output-available",
          input: { ref: "e7", element: "New agent" },
          output: { url: "http://127.0.0.1:5173/agents", title: "Agents" },
        },
      ]),
    });

    expect(line).toBe("Clicked New agent.");
  });
});

describe("getRunningLine in a Claude Code or Codex run", () => {
  const options = { entries: [], metadataReady: true, summary: undefined };
  const claude = { ...options, conversationType: "claudeCode" as const };
  const codex = { ...options, conversationType: "codex" as const };
  const update = progress("Tests are running. Next the build.");
  const webFetch = harnessPart("tool-WebFetch", {
    toolCallId: "toolu_fetch_1",
    input: {
      url: "https://svelte.dev/docs/svelte/$effect",
      prompt: "When does an effect re-run?",
    },
    output: { url: "https://svelte.dev/docs/svelte/$effect", code: 200, result: "Often." },
  });
  const exitPlan = harnessPart("tool-ExitPlanMode", {
    toolCallId: "toolu_exit_plan",
    input: { plan: "## Add jitter" },
    output: { plan: "## Add jitter", isAgent: false },
  });
  const taskList = harnessPart("tool-TaskList", {
    toolCallId: "toolu_tasks_1",
    input: {},
    output: {
      tasks: [
        { id: "1", subject: "Read the retry helper", status: "completed", blockedBy: [] },
        { id: "2", subject: "Add jitter", status: "in_progress", blockedBy: [] },
        { id: "3", subject: "Run the tests", status: "pending", blockedBy: [] },
      ],
    },
  });
  const updatePlan = harnessPart("tool-update_plan", {
    toolCallId: "call_plan_1",
    input: {
      plan: [
        { step: "Read the retry helper", status: "in_progress" },
        { step: "Add jitter", status: "pending" },
        { step: "Run the tests", status: "pending" },
      ],
    },
    output: "Plan updated",
  });
  const toolSearch = harnessPart("tool-ToolSearch", {
    toolCallId: "search-1",
    input: { query: "select:WebFetch" },
    output: { matches: ["WebFetch"] },
  });

  it("describes a Codex run's own shell command", () => {
    expect(
      getRunningLine({ ...codex, message: message([{ type: "step-start" }, codexShell]) }),
    ).toBe("Ran command.");
  });

  it("counts a finished step as newer than the last progress update", () => {
    expect(getRunningLine({ ...claude, message: message([update]) })).toBe("Tests are running.");
    expect(getRunningLine({ ...claude, message: message([update, subagent("agent-1")]) })).toBe(
      "Ran a subagent to count files.",
    );
  });

  it("describes a Claude Code run's page read, plan and task list", () => {
    const line = (parts: unknown[]) =>
      getRunningLine({ ...claude, message: message([{ type: "step-start" }, ...parts]) });

    expect(line([webFetch])).toBe("Read svelte.dev/docs/svelte/$effect.");
    expect(line([webFetch, exitPlan])).toBe("Proposed a plan.");
    expect(line([webFetch, exitPlan, taskList])).toBe("Updated the todos. 1 of 3 done.");
  });

  it("describes a Codex run's plan update", () => {
    expect(
      getRunningLine({ ...codex, message: message([{ type: "step-start" }, updatePlan]) }),
    ).toBe("Updated the todos. 0 of 3 done.");
  });

  it("skips the bookkeeping a Claude Code run keeps quiet", () => {
    expect(
      getRunningLine({
        ...claude,
        message: message([{ type: "step-start" }, webFetch, toolSearch]),
      }),
    ).toBe("Read svelte.dev/docs/svelte/$effect.");
  });

  it("describes the persisted step from its preview", () => {
    expect(
      getRunningLine({
        ...claude,
        message: undefined,
        summary: summary({ latestActivity: latestActivity(subagent("agent-1"), 1) }),
      }),
    ).toBe("Ran a subagent to count files.");
    expect(
      getRunningLine({
        ...codex,
        message: undefined,
        summary: summary({ latestActivity: latestActivity(codexShell, 1) }),
      }),
    ).toBe("Ran command.");
  });
});

describe("getRunningLine for steps the chain already names", () => {
  const options = {
    entries: [],
    metadataReady: true,
    summary: undefined,
    conversationType: "reintersect" as const,
  };
  const pdf = "retry-notes.pdf";
  const docs = "https://svelte.dev/docs/svelte/$effect";
  const page = { url: docs, title: "$effect • Svelte Docs" };

  it.each([
    ["TodoWrite", { input: { todos: TODOS } }, "Updated the todos. 1 of 3 done."],
    [
      "SetTodos",
      { input: { todos: TODOS.map(({ content, status }) => ({ title: content, status })) } },
      "Updated the todos. 1 of 3 done.",
    ],
    ["AddTodo", { input: { title: "Run the tests" } }, "Added a todo: Run the tests."],
    [
      "MarkTodoDone",
      {
        input: { id: "a" },
        output: { todos: [{ id: "a", title: "Add jitter", status: "completed" }] },
      },
      'Marked the todo "Add jitter" done. 1 of 1 done.',
    ],
    [
      "UpdateTodoStatus",
      {
        input: { id: "a", status: "in_progress" },
        output: { todos: [{ id: "a", title: "Run the tests", status: "in_progress" }] },
      },
      'Started the todo "Run the tests". 0 of 1 done.',
    ],
    ["ViewAsset", { input: { assetId: "asset-1" }, output: { fileName: pdf } }, `Viewed ${pdf}.`],
    [
      "FindInAsset",
      {
        input: { assetId: "asset-1", query: "jitter" },
        output: { fileName: pdf, results: [{}, {}] },
      },
      `Found 2 places in ${pdf}.`,
    ],
    [
      "RenderAssetPage",
      { input: { assetId: "asset-1", page: 3 }, output: { fileName: pdf, page: 3 } },
      `Looked at page 3 of ${pdf}.`,
    ],
    ["ViewLink", { input: { url: docs }, output: page }, "Read $effect • Svelte Docs."],
    [
      "FindInLink",
      { input: { url: docs, query: "untrack" }, output: page },
      "Searched $effect • Svelte Docs for “untrack”.",
    ],
    [
      "LookupEmoji",
      { input: { emojis: [":shipit:"] }, output: { results: [{ name: "shipit" }] } },
      "Looked up the :shipit: emoji.",
    ],
    ["ListEmojis", { input: {}, output: { results: [] } }, "Listed the emoji."],
  ])("names a %s step instead of saying Working…", (tool, fields, label) => {
    const part = { type: `tool-${tool}`, toolCallId: "step-1", state: "output-available" };

    expect(
      getRunningLine({
        ...options,
        message: message([{ type: "step-start" }, { output: {}, ...part, ...fields }]),
      }),
    ).toBe(label);
  });
});

describe("getRunDurationMs", () => {
  it("sums closed steps from the message timing", () => {
    expect(
      getRunDurationMs({
        message: message([{ type: "step-start", startedAt: 1000 }], {
          startedAt: 1000,
          finishedAt: 9000,
          steps: [
            { startedAt: 1000, finishedAt: 4000 },
            { startedAt: 5000, finishedAt: 9000 },
          ],
        }),
        fallbackStartedAt: 0,
      }),
    ).toBe(7000);
  });

  it("counts from the placeholder anchor while the run is live", () => {
    expect(
      getRunDurationMs({
        message: message([{ type: "step-start", startedAt: 1000 }], { startedAt: 1000, steps: [] }),
        fallbackStartedAt: 0,
        runningAtMs: 13_000,
      }),
    ).toBe(12_000);
  });

  it("falls back to the row's creation time without a message", () => {
    expect(
      getRunDurationMs({ message: undefined, fallbackStartedAt: 500, runningAtMs: 2500 }),
    ).toBe(2000);
  });
});

describe("getRunningLine progress and persisted steps", () => {
  const options = { entries: [], metadataReady: false, conversationType: "reintersect" as const };

  it("reads the first sentence of the newest update in the live stream", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([
          { type: "step-start" },
          reasoning("**Plan**\nLook things up", "done"),
          progress("**Linear** has no Platform team. Falling back to Engineering."),
        ]),
        summary: undefined,
      }),
    ).toBe("Linear has no Platform team.");
  });

  it("gives way to a live step that finished after the update", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([
          { type: "step-start" },
          progress("Reading the thread."),
          reasoning("**The retry ladder**\nBounded backoff", "done"),
        ]),
        summary: summary({ latestProgress: { anchor: 1, update: "Reading the thread." } }),
      }),
    ).toBe("Thought about the retry ladder.");
  });

  it("reads the persisted update until the live stream has parts", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([]),
        summary: summary({
          latestProgress: { anchor: 3, update: "_Drafting_ the timeline. Then filing." },
          lastSegment: segment("update", 3),
        }),
      }),
    ).toBe("Drafting the timeline.");
  });

  it("keeps the persisted update ahead of a text reply that followed it", () => {
    expect(
      getRunningLine({
        ...options,
        message: undefined,
        summary: summary({
          latestProgress: { anchor: 3, update: "Drafting the timeline." },
          lastSegment: segment("text", 4),
        }),
      }),
    ).toBe("Drafting the timeline.");
  });

  it("describes the persisted step once it is newer than the update", () => {
    expect(
      getRunningLine({
        ...options,
        message: undefined,
        summary: summary({
          latestProgress: { anchor: 3, update: "Drafting the timeline." },
          latestActivity: latestActivity(
            reasoning("**The retry ladder**\nBounded backoff", "done"),
            4,
          ),
          lastSegment: segment("chain", 4),
        }),
      }),
    ).toBe("Thought about the retry ladder.");
  });

  it("keeps a newer persisted update ahead of an older persisted step", () => {
    expect(
      getRunningLine({
        ...options,
        message: undefined,
        summary: summary({
          latestProgress: { anchor: 5, update: "Filing the issue." },
          latestActivity: latestActivity(
            reasoning("**The retry ladder**\nBounded backoff", "done"),
            2,
          ),
        }),
      }),
    ).toBe("Filing the issue.");
  });

  it("describes a settled thought that has no heading", () => {
    const line = getRunningLine({
      ...options,
      message: undefined,
      summary: summary({
        latestActivity: latestActivity(reasoning("Weighing options.", "done"), 1),
      }),
    });

    expect(line).toBe(m.agents_activity_reasoning_reasoned());
  });

  it("seeds a live card from the persisted step until the stream has one", () => {
    expect(
      getRunningLine({
        ...options,
        message: message([
          { type: "step-start" },
          reasoning("**Rate limits**\nToken", "streaming"),
        ]),
        summary: summary({
          latestActivity: latestActivity(
            reasoning("**The retry ladder**\nBounded backoff", "done"),
            1,
          ),
        }),
      }),
    ).toBe("Thought about the retry ladder.");
  });

  it("says nothing without a streamed or persisted step", () => {
    expect(getRunningLine({ ...options, message: undefined, summary: summary() })).toBeUndefined();
  });
});

describe("getPendingConnectionSlug", () => {
  const pending = (type: TranscriptPendingClientTool["type"], input: unknown) => ({
    toolCallId: "pending-1",
    type,
    input,
  });

  it("reads the toolkit a pending connection asks for", () => {
    expect(
      getPendingConnectionSlug(
        pending("tool-createConnection", { toolkitSlug: "linear", purpose: "file it" }),
      ),
    ).toBe("linear");
  });

  it("is empty for a question or a connection without a toolkit", () => {
    expect(
      getPendingConnectionSlug(pending("tool-multiChoice", { toolkitSlug: "linear" })),
    ).toBeUndefined();
    expect(getPendingConnectionSlug(pending("tool-createConnection", {}))).toBeUndefined();
    expect(getPendingConnectionSlug(undefined)).toBeUndefined();
  });
});

describe("getBlockedLine", () => {
  const connection = {
    toolCallId: "connect-1",
    type: "tool-createConnection",
    input: { toolkitSlug: "linear", purpose: "file the follow-up" },
  } satisfies TranscriptPendingClientTool;

  it("prefers the resolved app name over the raw slug", () => {
    expect(getBlockedLine({ tool: connection, toolkitName: "Linear" }).text).toBe(
      "Needs access to Linear",
    );
    expect(getBlockedLine({ tool: connection, toolkitName: undefined }).text).toBe(
      "Needs access to linear",
    );
  });

  it("keys a connection on its slug so a late app name does not read as new", () => {
    expect(getBlockedLine({ tool: connection, toolkitName: undefined }).key).toBe(
      getBlockedLine({ tool: connection, toolkitName: "Linear" }).key,
    );
  });

  it("names the first question, or a bare one when the tool sent none", () => {
    const question = (questions: unknown[]) => ({
      toolCallId: "ask-1",
      type: "tool-multiChoice" as const,
      input: { questions },
    });

    expect(
      getBlockedLine({
        tool: question([{ title: "Which repo?", replies: [] }]),
        toolkitName: undefined,
      }).text,
    ).toBe("Which repo?");
    expect(getBlockedLine({ tool: question([]), toolkitName: undefined }).text).toBe(
      "Has a question",
    );
  });
});

describe("integration and MCP steps in a run", () => {
  const options = {
    entries: [],
    metadataReady: false,
    summary: undefined,
    conversationType: "reintersect" as const,
  };

  it("names the connector a pending MCP connect is waiting on", () => {
    const tool = {
      toolCallId: "connect-mcp",
      type: "tool-createConnection",
      input: { connectorId: "connector-linear", purpose: "file the bug" },
    } satisfies TranscriptPendingClientTool;

    expect(getBlockedLine({ tool, toolkitName: undefined, connectorName: "Linear" }).text).toBe(
      "Needs access to Linear",
    );
    expect(getBlockedLine({ tool, toolkitName: undefined }).key).toBe(
      getBlockedLine({ tool, toolkitName: undefined, connectorName: "Linear" }).key,
    );
  });

  it("asks for more access when the connector named a missing scope", () => {
    const tool = {
      toolCallId: "connect-scope",
      type: "tool-createConnection",
      input: { connectorId: "connector-linear", scope: "issues:write", purpose: "file it" },
    } satisfies TranscriptPendingClientTool;

    expect(getBlockedLine({ tool, toolkitName: undefined, connectorName: "Linear" }).text).toBe(
      "Needs more access to Linear",
    );
  });

  it("describes a finished MCP step with its connector", () => {
    const line = getRunningLine({
      ...options,
      integrationNames: () => ({ connectorName: "Linear" }),
      message: message([
        { type: "step-start" },
        {
          type: "tool-mcp_linear__create_issue",
          toolCallId: "mcp-1",
          state: "output-available",
          input: {},
          output: { status: "completed", isError: false, text: "Created", truncated: false },
        },
      ]),
    });

    expect(line).toBe("Used create issue in Linear.");
  });

  it("names the connector in a finished MCP connect step", () => {
    const line = getRunningLine({
      ...options,
      connectorName: (connectorId) => (connectorId === "connector-linear" ? "Linear" : undefined),
      message: message([
        { type: "step-start" },
        {
          type: "tool-createConnection",
          toolCallId: "connect-1",
          state: "output-available",
          input: { connectorId: "connector-linear", purpose: "file it" },
          output: { connectorId: "connector-linear", outcome: "connected" },
        },
      ]),
    });

    expect(line).toBe(m.agents_activity_connection_connected({ toolkitName: "Linear" }));
  });

  it("names the toolkit in a finished app connect step and keeps MCP targets off toolkit names", () => {
    const connectStep = (input: Record<string, string>, output: Record<string, string>) =>
      message([
        { type: "step-start" },
        {
          type: "tool-createConnection",
          toolCallId: "connect-1",
          state: "output-available",
          input: { ...input, purpose: "file it" },
          output,
        },
      ]);
    const toolkitName = (slug: string) => (slug === "linear" ? "Linear" : undefined);

    expect(
      getRunningLine({
        ...options,
        toolkitName,
        message: connectStep(
          { toolkitSlug: "linear" },
          { toolkitSlug: "linear", outcome: "connected" },
        ),
      }),
    ).toBe(m.agents_activity_connection_connected({ toolkitName: "Linear" }));
    expect(
      getRunningLine({
        ...options,
        toolkitName,
        message: connectStep(
          { connectorId: "linear", toolkitSlug: "linear" },
          { connectorId: "linear", outcome: "connected" },
        ),
      }),
    ).toBe(m.agents_activity_connection_connected({ toolkitName: m.common_labels_an_app() }));
  });

  it("reads the connector a pending MCP connect is waiting on", () => {
    expect(
      getPendingConnector({
        toolCallId: "connect-mcp",
        type: "tool-createConnection",
        input: { connectorId: "connector-linear", purpose: "file the bug" },
      }),
    ).toStrictEqual({ kind: "mcp", connectorId: "connector-linear" });
    expect(
      getPendingConnector({
        toolCallId: "connect-app",
        type: "tool-createConnection",
        input: { toolkitSlug: "linear", purpose: "file the bug" },
      }),
    ).toBeUndefined();
  });
});
