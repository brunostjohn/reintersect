import type {
  TranscriptChainSegment,
  TranscriptItem,
  TranscriptPart,
  TranscriptTiming,
} from "@reintersect/database/agentTranscript";
import type { ConversationType } from "@reintersect/database/browser";
import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { ConversationCore } from "$lib/components/agents/conversation";
import type { HarnessToolTimings } from "$lib/components/agents/harness/types";
import type { LiveItem } from "$lib/components/agents/live";
import type { AgentSegmentEventRow } from "$lib/components/agents/model";
import type { ChainPart } from "$lib/components/agents/parts/types";
import {
  HARNESS_CLAUDE_ACTIVITY_PARTS,
  HARNESS_CLAUDE_TURN_PARTS,
  HARNESS_CODEX_TURN_PARTS,
} from "@reintersect/database/agentFixtures";
import {
  foldAssistantTranscript,
  projectItemPreview,
  summarizeChain,
  transcriptItemId,
  transcriptSegmentKey,
} from "@reintersect/database/agentTranscript";
import { Option, Schema, Struct } from "effect";
import { conversationTask } from "$lib/components/agents/activity/taskFixtures";
import { STORY_CONVERSATION_ID, storyCore, storyTurn } from "./segmentRowStoryFixtures";

export interface ChainStoryBlock {
  title: string;
  note: string;
  parts: ReadonlyArray<ChainPart>;
  active?: boolean;
}

interface ChainStoryView {
  current: unknown;
  details: unknown;
}

const REASONING_BODY = `The terminal renders three stacked backgrounds and only one of them is
mine to set. The bundled stylesheet paints \`.xterm-viewport\` black, the viewport writes
\`theme.background\` inline onto the scrollable element, and the host div inherits whatever card it
lands in.

So the fix is not one value. It is three:

1. Make the vendored viewport transparent.
2. Override the inline background with an author-important rule.
3. Keep a real \`theme.background\` anyway, because selection blending needs it.

That last one is counterintuitive enough that I want to write it down before I forget it.`;

const part = (type: string, state: string, input?: unknown, output?: unknown) =>
  ({
    type,
    state,
    toolCallId: `${type}-${state}-${Math.random().toString(36).slice(2, 8)}`,
    input,
    output,
  }) as unknown as ChainPart;

const reasoning = (text: string, state: "streaming" | "done" = "done") =>
  ({ type: "reasoning", state, text }) as unknown as ChainPart;

const TODOS = [
  { id: "a", title: "Neutralise the vendored viewport", status: "completed" as const },
  {
    id: "b",
    title: "Resolve the theme from tokens",
    activeForm: "Resolving the theme from tokens",
    status: "in_progress" as const,
  },
  { id: "c", title: "Restyle the scrollbar slider", status: "pending" as const },
];

const STEP_MS = [4200, 3100, 2600, 2100, 1900, 1500];

const timingFor = (count: number): TranscriptTiming => {
  const startedAt = Date.now() - 20_000;
  const steps = Array.from({ length: count }, (_, index) => {
    const stepStart = startedAt + index * 200;

    return { startedAt: stepStart, finishedAt: stepStart + (STEP_MS[index] ?? 1800) };
  });

  return { startedAt, finishedAt: steps.at(-1)?.finishedAt, steps };
};

export const REASONING_BLOCKS: ChainStoryBlock[] = [
  {
    title: "Reasoning, with a body",
    note: "One Codex summary is still a group row: the heading titles it, and every sentence of the body takes its own dot.",
    parts: [reasoning(`**Reading the terminal surface**\n\n${REASONING_BODY}`)],
  },
  {
    title: "Reasoning, heading only",
    note: "A summary that never grew a body opens to its heading sentence alone.",
    parts: [reasoning("**Checking the token ramp**")],
  },
  {
    title: "Reasoning, one-liners grouped",
    note: "Adjacent heading-only summaries fold into one row titled by the latest. Expand for all of them.",
    parts: [
      reasoning("**Scoping the change**"),
      reasoning("**Checking the token ramp**"),
      reasoning("**Confirming the override order**"),
    ],
  },
  {
    title: "Reasoning, one-liners streaming",
    note: "The tail is still arriving, so the title cascades as each heading lands and the row never reads a duration.",
    parts: [
      reasoning("**Scoping the change**"),
      reasoning("**Checking the token ramp**"),
      reasoning("**Confirming the override", "streaming"),
    ],
    active: true,
  },
  {
    title: "Reasoning, Codex summaries with bodies",
    note: "Two adjacent summaries, each with a body: one row, and a dot per sentence across both of them.",
    parts: [
      reasoning(
        "**Scoping the change**\n\nThe rail draws one row per summary today. A run of them should read as one thought.",
      ),
      reasoning(`**Reading the terminal surface**\n\n${REASONING_BODY}`),
    ],
  },
  {
    title: "Reasoning, streaming",
    note: "Mid-thought: the chain is open and the step shimmers.",
    parts: [
      reasoning(`**Weighing the reflow cost**\n\n${REASONING_BODY.slice(0, 240)}`, "streaming"),
    ],
    active: true,
  },
  {
    title: "Reasoning, long heading",
    note: "A heading that outruns one line, where truncation meets the rail.",
    parts: [
      reasoning(
        "**Deciding whether the scrollbar slider should be styled through the overview ruler width option or through author-important CSS overrides**\n\nBoth reach the same pixels.",
      ),
    ],
  },
  {
    title: "Reasoning, plain prose, settled",
    note: "Claude's summarized thinking has no heading, so the settled row reads the time it took.",
    parts: [
      {
        ...reasoning(REASONING_BODY),
        startedAt: Date.now() - 44_000,
        finishedAt: Date.now() - 20_000,
      } as ChainPart,
    ],
  },
  {
    title: "Reasoning, plain prose, streaming",
    note: "The same row mid-thought: the label counts up beside the shimmer.",
    parts: [
      {
        ...reasoning(REASONING_BODY.slice(0, 240), "streaming"),
        startedAt: Date.now() - 12_000,
      } as ChainPart,
    ],
    active: true,
  },
];

export const TODO_BLOCKS: ChainStoryBlock[] = [
  {
    title: "Todos, updated",
    note: "SetTodos and TodoWrite settle with a completed count.",
    parts: [part("tool-SetTodos", "output-available", { todos: TODOS })],
  },
  {
    title: "Todos, in flight",
    note: "While streaming, the active todo's activeForm becomes the label.",
    parts: [part("tool-SetTodos", "input-available", { todos: TODOS })],
    active: true,
  },
  {
    title: "Todos, cleared and failed",
    note: "An empty list reads as cleared; the error state states the failure.",
    parts: [
      part("tool-SetTodos", "output-available", { todos: [] }),
      part("tool-SetTodos", "output-error", { todos: TODOS }),
    ],
  },
  {
    title: "Todos, single-item verbs",
    note: "Add, check off, and the three status verbs, each carrying progress.",
    parts: [
      part("tool-AddTodo", "output-available", { title: "Restyle the scrollbar slider" }),
      part("tool-MarkTodoDone", "output-available", { id: "a" }, { todos: TODOS }),
      part(
        "tool-UpdateTodoStatus",
        "output-available",
        { id: "b", status: "in_progress" },
        { todos: TODOS },
      ),
      part(
        "tool-UpdateTodoStatus",
        "output-available",
        { id: "c", status: "pending" },
        { todos: TODOS },
      ),
    ],
  },
];

export const TOOL_BLOCKS: ChainStoryBlock[] = [
  {
    title: "Tool search",
    note: "Searching the catalogue for a capability, settled and failed.",
    parts: [
      part("tool-SearchConnectorTools", "output-available", {
        queries: [{ use_case: "post a message to a channel" }],
      }),
      part("tool-SearchConnectorTools", "output-available", {
        queries: [{ use_case: "a" }, { use_case: "b" }],
      }),
      part("tool-SearchConnectorTools", "output-error", { queries: [] }),
    ],
  },
  {
    title: "Workbench",
    note: "With a thought, without one, and declined.",
    parts: [
      part("tool-ConnectorWorkbench", "output-available", {
        thought: "Reconcile the two exports before writing",
      }),
      part("tool-ConnectorWorkbench", "output-available", {}),
      part("tool-ConnectorWorkbench", "output-denied", {}),
    ],
  },
  {
    title: "Connection",
    note: "createConnection resolves its toolkit logo and name asynchronously.",
    parts: [
      part(
        "tool-createConnection",
        "output-available",
        { toolkitSlug: "github" },
        { outcome: "connected", toolkitSlug: "github" },
      ),
      part(
        "tool-createConnection",
        "output-available",
        { toolkitSlug: "linear" },
        { outcome: "alreadyConnected", toolkitSlug: "linear" },
      ),
      part("tool-createConnection", "input-available", { toolkitSlug: "slack" }),
    ],
  },
];

const QUESTION_INPUT = {
  questions: [
    {
      title: "Which surface should the terminal match?",
      replies: [
        { reply: "The card it sits in", recommended: true },
        { reply: "A fixed dark slab" },
      ],
    },
    {
      title: "Keep wheel containment?",
      replies: [{ reply: "Yes", recommended: true }, { reply: "No" }],
    },
  ],
};

export const INTERACTIVE_BLOCKS: ChainStoryBlock[] = [
  {
    title: "Questions",
    note: "multiChoice expands to the answers, marking the recommended reply.",
    parts: [
      part("tool-multiChoice", "output-available", QUESTION_INPUT, {
        answers: [
          {
            question: "Which surface should the terminal match?",
            selected: "reply",
            reply: "The card it sits in",
          },
          { question: "Keep wheel containment?", selected: "skipped" },
        ],
      }),
    ],
  },
  {
    title: "Questions, awaiting an answer",
    note: "Pending questions shimmer until the member replies.",
    parts: [part("tool-multiChoice", "input-available", QUESTION_INPUT)],
    active: true,
  },
  {
    title: "Multi execute",
    note: "Fans out into web-search and connected-app rows once tool metadata resolves.",
    parts: [
      part("tool-ExecuteConnectorTools", "output-available", {
        tools: [
          {
            tool_slug: "COMPOSIO_SEARCH_TAVILY_SEARCH",
            arguments: { query: "xterm 6 viewport" },
          },
          { tool_slug: "GITHUB_CREATE_AN_ISSUE", arguments: {} },
        ],
      }),
    ],
  },
];

const fileChange = (path: string, status: string, additions: number, deletions: number) => ({
  path,
  status,
  patch: "@@ -1,2 +1,3 @@\n-const a = 1;\n+const a = 2;\n",
  binary: false,
  additions,
  deletions,
});

export const CODING_BLOCKS: ChainStoryBlock[] = [
  {
    title: "Reads, grouped",
    note: "Two or more consecutive reads collapse into one group row.",
    parts: [
      part("tool-ReadFile", "output-available", { path: "src/lib/TerminalOutput.svelte" }, {}),
      part("tool-ReadFile", "output-available", { path: "src/lib/terminalTheme.ts" }, {}),
      part("tool-SearchFiles", "output-available", { query: "xterm-viewport" }, { matches: [] }),
    ],
  },
  {
    title: "Edits, grouped",
    note: "Consecutive file mutations collapse the same way.",
    parts: [
      part(
        "tool-EditFile",
        "output-available",
        { path: "src/lib/terminalTheme.ts" },
        { changes: [fileChange("src/lib/terminalTheme.ts", "modified", 42, 6)], summary: "" },
      ),
      part(
        "tool-EditFile",
        "output-available",
        { path: "src/lib/terminalSession.svelte.ts" },
        {
          changes: [fileChange("src/lib/terminalSession.svelte.ts", "created", 118, 0)],
          summary: "",
        },
      ),
    ],
  },
  {
    title: "Exploration, grouped",
    note: "Consecutive list and search steps collapse into one exploration row.",
    parts: [
      part("tool-ListFiles", "output-available", { path: "apps/dashboard" }, {}),
      part("tool-SearchFiles", "output-available", { query: "onkeydown" }, { matches: [] }),
      part("tool-SearchFiles", "output-available", { query: "keydown" }, { matches: [] }),
      part("tool-SearchFiles", "output-available", { query: "toast." }, { matches: [] }),
      part("tool-SearchFiles", "output-available", { query: "confetti" }, { matches: [] }),
    ],
  },
  {
    title: "Single coding steps",
    note: "Ungrouped coding rows, each carrying its own icon.",
    parts: [
      part("tool-ListFiles", "output-available", { path: "src/lib" }, {}),
      part("tool-GetWorkStatus", "output-available", {}, {}),
    ],
  },
];

export const MIXED_PARTS = [
  reasoning(`**Reading the terminal surface**\n${REASONING_BODY}`),
  part("tool-SetTodos", "output-available", { todos: TODOS }),
  part("tool-ReadFile", "output-available", { path: "src/lib/TerminalOutput.svelte" }, {}),
  part("tool-ReadFile", "output-available", { path: "src/lib/terminalTheme.ts" }, {}),
  part("tool-SearchConnectorTools", "output-available", {
    queries: [{ use_case: "post a message to a channel" }],
  }),
  reasoning("**Confirming the override order**"),
];

export const CHAIN_BLOCKS: ChainStoryBlock[] = [
  {
    title: "Settled",
    note: "A finished chain, collapsed until opened.",
    parts: MIXED_PARTS,
  },
  {
    title: "Working",
    note: "The same chain mid-turn: open, with the last step shimmering.",
    parts: MIXED_PARTS.slice(0, 4),
    active: true,
  },
  {
    title: "No steps",
    note: "A chain with no parts renders the label alone, with no disclosure control.",
    parts: [],
  },
];

const COMPLETE = { type: "complete" };
const FIRST_PART_INDEX = 1;

const QueryArgs = Schema.Struct({
  segmentId: Schema.optional(Schema.String),
  itemId: Schema.optional(Schema.String),
});

const decodeArgs = Schema.decodeUnknownOption(QueryArgs);

interface ChainSceneSource {
  title: string;
  note: string;
  items: ReadonlyArray<TranscriptItem>;
  active: boolean;
  live?: boolean;
  toolTiming?: HarnessToolTimings;
}

const blockSource = ({ title, note, parts, active }: ChainStoryBlock): ChainSceneSource => ({
  title,
  note,
  active: active === true,
  items: parts.map((blockPart, offset) => ({
    partIndex: FIRST_PART_INDEX + offset,
    stepIndex: offset,
    segmentAnchor: 0,
    hidden: false,
    part: blockPart as TranscriptPart,
  })),
});

const sceneOf = (
  { title, note, items, active, live = false, toolTiming }: ChainSceneSource,
  index: number,
) => {
  const messageId = `chain-story-${index}`;
  const segmentId = `segment-${messageId}`;
  const stepCount = items.reduce((count, { stepIndex }) => Math.max(count, stepIndex + 1), 0);
  const timing = timingFor(stepCount);
  const visible = items.filter(({ hidden }) => !hidden);
  const segment: TranscriptChainSegment = {
    kind: "chain",
    anchor: 0,
    complete: !active,
    firstStepIndex: 0,
    lastStepIndex: Math.max(0, stepCount - 1),
    startedAt: timing.startedAt,
  };
  const row: AgentSegmentEventRow = {
    id: `event-${segmentId}`,
    sortPath: `story/${index}`,
    parentId: `event-${messageId}`,
    assistantSegmentId: segmentId,
    assistantSegment: {
      id: segmentId,
      conversationId: STORY_CONVERSATION_ID,
      assistantMessageId: messageId,
      ...segment,
      part: null,
      summary: summarizeChain({ segment, items, timing, chainOrdinal: 0 }),
    },
    ...(live ? { live: true, key: transcriptSegmentKey(messageId, segment.anchor) } : {}),
  };
  const liveItems: LiveItem[] = live
    ? visible.map((item) => ({
        key: transcriptItemId(messageId, item.partIndex),
        partIndex: item.partIndex,
        stepIndex: item.stepIndex,
        hidden: false,
        part: item.part as LiveItem["part"],
        preview: projectItemPreview(item),
      }))
    : [];

  return {
    scene: {
      title,
      note,
      row,
      turn: storyTurn({
        messageId,
        timing,
        startedAt: timing.startedAt,
        liveItems: () => liveItems,
        ...(toolTiming === undefined ? {} : { toolTiming }),
        ...(active
          ? { turnActive: true, chainsActive: true, settled: false, streaming: true }
          : {}),
      }),
    },
    segmentId,
    itemRows: live
      ? []
      : visible.map((item) => ({
          id: transcriptItemId(messageId, item.partIndex),
          partIndex: item.partIndex,
          stepIndex: item.stepIndex,
          type: item.part.type,
          toolCallId: "toolCallId" in item.part ? item.part.toolCallId : null,
          hidden: false,
          preview: projectItemPreview(item),
        })),
    details: visible.map((item) => ({
      itemId: transcriptItemId(messageId, item.partIndex),
      part: item.part,
    })),
  };
};

const viewForScenes = (built: ReadonlyArray<ReturnType<typeof sceneOf>>) => {
  const itemsBySegment = new Map(built.map(({ segmentId, itemRows }) => [segmentId, itemRows]));
  const detailsById = new Map(
    built.flatMap(({ details }) => details.map((detail) => [detail.itemId, detail] as const)),
  );

  return (queryName: string | undefined, args: unknown): ChainStoryView | undefined => {
    const { segmentId, itemId } = Option.getOrElse(decodeArgs(args), () => ({
      segmentId: undefined,
      itemId: undefined,
    }));

    if (queryName === "ai.chainItems") {
      return { current: itemsBySegment.get(segmentId ?? "") ?? [], details: COMPLETE };
    }
    if (queryName === "ai.chainItemDetail") {
      return { current: detailsById.get(itemId ?? ""), details: COMPLETE };
    }

    return undefined;
  };
};

export const chainStoryCatalogue = (blocks: ReadonlyArray<ChainStoryBlock>) => {
  const built = blocks.map((block, index) => sceneOf(blockSource(block), index));

  return { scenes: built.map(({ scene }) => scene), viewFor: viewForScenes(built) };
};

export const FULL_CHAIN_PARTS: ReadonlyArray<ChainPart> = [
  ...MIXED_PARTS,
  ...CODING_BLOCKS.flatMap(({ parts }) => parts),
  ...TOOL_BLOCKS.flatMap(({ parts }) => parts),
];

type RawPart = Record<string, unknown> & { type: string };

type TaskState = ConversationTask["state"];

interface HarnessStoryBlock {
  title: string;
  note: string;
  parts: ReadonlyArray<RawPart>;
  shape: "collapsed" | "working" | "open";
  tasks?: ReadonlyArray<ConversationTask>;
  toolTiming?: HarnessToolTimings;
}

export interface HarnessStory {
  conversationType: Exclude<ConversationType, "reintersect">;
  blocks: ReadonlyArray<HarnessStoryBlock>;
}

const SECOND_MS = 1000;

const NOW_MS = Date.now();

const chainOnly = (parts: ReadonlyArray<unknown>) =>
  (parts as ReadonlyArray<RawPart>).filter(({ type }) => type !== "text");

const leftRunning = (parts: ReadonlyArray<RawPart>, count: number) => {
  const taken = parts.slice(0, count);

  return taken.map(
    (rawPart, index): RawPart =>
      index === taken.length - 1
        ? { ...Struct.omit(rawPart, "output"), type: rawPart.type, state: "input-available" }
        : rawPart,
  );
};

const CLAUDE_UNAME_CALL = "toolu_013pt3Hpez8bUkn9bRvTdx2p";

const CLAUDE_COMMAND_CALL = "toolu_01J5HmMZhwN3F7FgjxQ8Q1Wj";

const CLAUDE_SUBAGENT_CALL = "toolu_01F29zprcFtGYnUJZHkSZbuD";

const CLAUDE_TURN = chainOnly([...HARNESS_CLAUDE_TURN_PARTS, ...HARNESS_CLAUDE_ACTIVITY_PARTS]);

const CLAUDE_MID_TURN = leftRunning(CLAUDE_TURN, 7);

const CLAUDE_TIMING: HarnessToolTimings = {
  [CLAUDE_UNAME_CALL]: {
    startedAt: NOW_MS - 18 * SECOND_MS,
    finishedAt: NOW_MS - 15.7 * SECOND_MS,
  },
};

const settledTask = (durationMs: number) => ({
  state: "Completed" as const,
  startedAt: NOW_MS - 4 * 60 * SECOND_MS,
  finishedAt: NOW_MS - 4 * 60 * SECOND_MS + durationMs,
  updatedAt: NOW_MS - 4 * 60 * SECOND_MS + durationMs,
});

const CLAUDE_TASKS = [
  conversationTask({
    id: "task-claude-ticks",
    kind: "BackgroundCommand",
    toolCallId: CLAUDE_COMMAND_CALL,
    ...settledTask(40 * SECOND_MS),
  }),
  conversationTask({
    id: "task-claude-subagent",
    kind: "Subagent",
    toolCallId: CLAUDE_SUBAGENT_CALL,
    summary: "There are **7** entries in `/reintersect/sandbox`.",
    ...settledTask(84 * SECOND_MS),
  }),
];

const CODEX_TURN = chainOnly(HARNESS_CODEX_TURN_PARTS);

const CODEX_MID_TURN = leftRunning(CODEX_TURN, 8);

const SUBAGENT_BRIEFS = [
  "Map the command rows",
  "Find every queue row",
  "Read the panel tab kinds",
];

const SUBAGENT_ACTIVITIES = [
  "Reading CommandActivity.svelte",
  "Searching queue/ for QueueTodoRow",
  "Reading panel/tabKinds.ts",
];

const reasoningStep = (text: string): RawPart => ({ type: "reasoning", state: "done", text });

const fanOutParts = (scene: string): RawPart[] => [
  { type: "step-start" },
  reasoningStep(
    "**Splitting the audit**\n\nThree areas can be read in parallel, so each gets its own subagent while the dev server starts.",
  ),
  ...SUBAGENT_BRIEFS.map((description, index) => ({
    type: "tool-Agent",
    toolCallId: `toolu_${scene}_agent_${index}`,
    state: "output-available",
    providerExecuted: true,
    input: {
      description,
      prompt: `${description}. Report file paths only.`,
      subagent_type: "Explore",
      run_in_background: true,
    },
    output: {
      isAsync: true,
      status: "async_launched",
      agentId: `${scene}agent${index}`,
      description,
    },
  })),
  {
    type: "tool-bash",
    toolCallId: `toolu_${scene}_server`,
    state: "output-available",
    providerExecuted: true,
    input: { command: "pnpm dev", description: "Start the dev server", run_in_background: true },
    output: { stdout: "", stderr: "", interrupted: false, backgroundTaskId: `${scene}server` },
  },
];

interface FanOutTasksOptions {
  scene: string;
  subagents: ReadonlyArray<TaskState>;
  server: TaskState;
}

const fanOutTask = (state: TaskState, index: number) =>
  state === "Running"
    ? {
        state,
        startedAt: NOW_MS - (index + 1) * 23 * SECOND_MS,
        activity: SUBAGENT_ACTIVITIES[index] ?? null,
      }
    : { summary: `${SUBAGENT_BRIEFS[index]}: done.`, ...settledTask((index + 2) * 9 * SECOND_MS) };

const fanOutTasks = ({ scene, subagents, server }: FanOutTasksOptions) => [
  ...subagents.map((state, index) =>
    conversationTask({
      id: `task-${scene}-agent-${index}`,
      kind: "Subagent",
      toolCallId: `toolu_${scene}_agent_${index}`,
      description: SUBAGENT_BRIEFS[index] ?? "",
      ...fanOutTask(state, index),
    }),
  ),
  conversationTask({
    id: `task-${scene}-server`,
    kind: "BackgroundCommand",
    toolCallId: `toolu_${scene}_server`,
    ...(server === "Running"
      ? {
          state: server,
          startedAt: NOW_MS - 134 * SECOND_MS,
          activity: "Local: http://localhost:5173/",
        }
      : settledTask(40 * SECOND_MS)),
  }),
];

const STOPPED_FAN_OUT: RawPart[] = [
  ...fanOutParts("stopped").slice(0, 2),
  {
    type: "tool-Agent",
    toolCallId: "toolu_stopped_agent",
    state: "input-available",
    providerExecuted: true,
    input: {
      description: "Audit the retry callers",
      prompt: "Find every caller of retry().",
      subagent_type: "Explore",
    },
  },
];

const SETTLED_FAN_OUT_TASKS = {
  subagents: ["Completed", "Completed", "Completed"],
  server: "Completed",
} satisfies Omit<FanOutTasksOptions, "scene">;

export const HARNESS_STORIES = {
  claudeCode: {
    conversationType: "claudeCode",
    blocks: [
      {
        title: "Settled",
        note: "A captured Claude Code turn, read from its item previews: a write, a read, a shell command, an edit, a grep through the shell read as a file search, a background command and a background subagent. The tool search and the read of the task's output file stay out. The summary counts the subagent.",
        parts: CLAUDE_TURN,
        shape: "collapsed",
        tasks: CLAUDE_TASKS,
        toolTiming: CLAUDE_TIMING,
      },
      {
        title: "Settled, open",
        note: "The same turn with every step in view. Each step opens onto its full part.",
        parts: CLAUDE_TURN,
        shape: "open",
        tasks: CLAUDE_TASKS,
        toolTiming: CLAUDE_TIMING,
      },
      {
        title: "Working",
        note: "The turn mid-flight, streamed live: open, with the shell command still running.",
        parts: CLAUDE_MID_TURN,
        shape: "working",
      },
      {
        title: "Stopped",
        note: "The turn ended while that command was still running, so the step reads as stopped.",
        parts: CLAUDE_MID_TURN,
        shape: "open",
      },
    ],
  },
  claudeSubagents: {
    conversationType: "claudeCode",
    blocks: [
      {
        title: "Working",
        note: "Three subagents fan out while the dev server starts in the background. The group counts the two still running, and every row reads its state from the conversation's task rows.",
        parts: fanOutParts("working"),
        shape: "working",
        tasks: fanOutTasks({
          scene: "working",
          subagents: ["Running", "Running", "Completed"],
          server: "Running",
        }),
      },
      {
        title: "Settled",
        note: "The same turn once every row finished. The summary counts the three subagents.",
        parts: [...fanOutParts("settled"), reasoningStep("**Reading what came back**")],
        shape: "collapsed",
        tasks: fanOutTasks({ scene: "settled", ...SETTLED_FAN_OUT_TASKS }),
      },
      {
        title: "Settled, open",
        note: "The finished turn with the group in view. Open it for each subagent's row.",
        parts: [...fanOutParts("open"), reasoningStep("**Reading what came back**")],
        shape: "open",
        tasks: fanOutTasks({ scene: "open", ...SETTLED_FAN_OUT_TASKS }),
      },
      {
        title: "Stopped",
        note: "The turn ended while a subagent it was waiting on was still running.",
        parts: STOPPED_FAN_OUT,
        shape: "open",
      },
    ],
  },
  codex: {
    conversationType: "codex",
    blocks: [
      {
        title: "Settled",
        note: "A captured Codex turn, read from its item previews: apply_patch file changes (the duplicate fileChange events are folded away), a cat read as a file read, an rg read as a file search, and one real shell command.",
        parts: CODEX_TURN,
        shape: "collapsed",
      },
      {
        title: "Settled, open",
        note: "The same turn with every step in view. Each file change opens onto its patch.",
        parts: CODEX_TURN,
        shape: "open",
      },
      {
        title: "Working",
        note: "The turn mid-flight, streamed live, with the shell command still running.",
        parts: CODEX_MID_TURN,
        shape: "working",
      },
      {
        title: "Stopped",
        note: "The turn ended while that command was still running.",
        parts: CODEX_MID_TURN,
        shape: "open",
      },
    ],
  },
} satisfies Record<string, HarnessStory>;

const harnessSource = ({
  title,
  note,
  parts,
  shape,
  toolTiming,
}: HarnessStoryBlock): ChainSceneSource => ({
  title,
  note,
  items: foldAssistantTranscript(parts as unknown as TranscriptPart[]).items,
  active: shape === "working",
  live: shape === "working",
  toolTiming,
});

export const harnessStoryCatalogue = ({ conversationType, blocks }: HarnessStory) => {
  const scenes = blocks.map((block, index) =>
    block.shape === "open"
      ? { shape: "open" as const, block }
      : { shape: "row" as const, built: sceneOf(harnessSource(block), index) },
  );

  return {
    core: { ...storyCore, conversationType } as unknown as ConversationCore,
    tasks: blocks.flatMap(({ shape, tasks = [] }) => (shape === "open" ? [] : tasks)),
    scenes: scenes.map((scene) =>
      scene.shape === "open"
        ? { ...scene.block, shape: scene.shape, tasks: scene.block.tasks ?? [] }
        : { ...scene.built.scene, shape: scene.shape },
    ),
    viewFor: viewForScenes(scenes.flatMap((scene) => (scene.shape === "row" ? [scene.built] : []))),
  };
};
