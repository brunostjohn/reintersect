import type {
  TranscriptChainSegment,
  TranscriptItem,
  TranscriptPart,
  TranscriptTiming,
} from "@reintersect/database/agentTranscript";
import type { AgentSegmentEventRow } from "$lib/components/agents/model";
import type { ChainPart } from "$lib/components/agents/parts/types";
import {
  projectItemPreview,
  summarizeChain,
  transcriptItemId,
} from "@reintersect/database/agentTranscript";
import { Option, Schema } from "effect";
import { STORY_CONVERSATION_ID, storyTurn } from "./segmentRowStoryFixtures";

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

const sceneOf = (block: ChainStoryBlock, index: number) => {
  const messageId = `chain-story-${index}`;
  const segmentId = `segment-${messageId}`;
  const timing = timingFor(block.parts.length);
  const active = block.active === true;
  const items: TranscriptItem[] = block.parts.map((blockPart, offset) => ({
    partIndex: FIRST_PART_INDEX + offset,
    stepIndex: offset,
    segmentAnchor: 0,
    hidden: false,
    part: blockPart as TranscriptPart,
  }));
  const segment: TranscriptChainSegment = {
    kind: "chain",
    anchor: 0,
    complete: !active,
    firstStepIndex: 0,
    lastStepIndex: Math.max(0, block.parts.length - 1),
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
  };

  return {
    scene: {
      title: block.title,
      note: block.note,
      row,
      turn: storyTurn({
        messageId,
        timing,
        startedAt: timing.startedAt,
        ...(active
          ? { turnActive: true, chainsActive: true, settled: false, streaming: true }
          : {}),
      }),
    },
    segmentId,
    itemRows: items.map((item) => ({
      id: transcriptItemId(messageId, item.partIndex),
      partIndex: item.partIndex,
      stepIndex: item.stepIndex,
      type: item.part.type,
      toolCallId: "toolCallId" in item.part ? item.part.toolCallId : null,
      hidden: false,
      preview: projectItemPreview(item),
    })),
    details: items.map((item) => ({
      itemId: transcriptItemId(messageId, item.partIndex),
      part: item.part,
    })),
  };
};

export const chainStoryCatalogue = (blocks: ReadonlyArray<ChainStoryBlock>) => {
  const built = blocks.map(sceneOf);
  const itemsBySegment = new Map(built.map(({ segmentId, itemRows }) => [segmentId, itemRows]));
  const detailsById = new Map(
    built.flatMap(({ details }) => details.map((detail) => [detail.itemId, detail] as const)),
  );

  return {
    scenes: built.map(({ scene }) => scene),
    viewFor: (queryName: string | undefined, args: unknown): ChainStoryView | undefined => {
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
    },
  };
};

export const FULL_CHAIN_PARTS: ReadonlyArray<ChainPart> = [
  ...MIXED_PARTS,
  ...CODING_BLOCKS.flatMap(({ parts }) => parts),
  ...TOOL_BLOCKS.flatMap(({ parts }) => parts),
];
