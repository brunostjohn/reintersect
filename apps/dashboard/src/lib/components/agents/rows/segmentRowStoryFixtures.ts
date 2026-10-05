import type {
  TranscriptChainSummary,
  TranscriptPart,
  TranscriptSegmentRowKind,
  TranscriptTiming,
} from "@reintersect/database/agentTranscript";
import type { ConversationCore } from "$lib/components/agents/conversation";
import type { LiveItem } from "$lib/components/agents/live";
import type { AgentSegmentEventRow, AssistantMessageRow } from "$lib/components/agents/model";
import type { ChainPart } from "$lib/components/agents/parts/types";
import type { TurnView } from "$lib/components/agents/turns";
import { projectItemPreview, transcriptItemId } from "@reintersect/database/agentTranscript";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";

export const STORY_CONVERSATION_ID = "conversation-segment-story";
export const STORY_MESSAGE_ID = "assistant-segment-story";
export const STORY_CHAIN_ANCHOR = 4;

const NOW_MS = Date.now();

const reasoning = (text: string, state: "streaming" | "done" = "done") =>
  ({
    type: "reasoning",
    state,
    text,
    startedAt: NOW_MS - 30_000,
    ...(state === "done" ? { finishedAt: NOW_MS - 24_000 } : {}),
  }) as unknown as ChainPart;

const todos = (state: "input-available" | "output-available") =>
  ({
    type: "tool-SetTodos",
    toolCallId: `story-todos-${state}`,
    state,
    input: {
      todos: [
        { id: "a", title: "Find where the chain opens", status: "completed" },
        {
          id: "b",
          title: "Split the rows",
          activeForm: "Splitting the rows",
          status: state === "output-available" ? "completed" : "in_progress",
        },
        { id: "c", title: "Measure the handover", status: "pending" },
      ],
    },
    ...(state === "output-available" ? { output: {} } : {}),
  }) as unknown as ChainPart;

const codingStep = (name: string, input: unknown, output: unknown) =>
  ({
    type: `tool-${name}`,
    state: "output-available",
    toolCallId: `story-${name}-${JSON.stringify(input)}`,
    input,
    output,
  }) as unknown as ChainPart;

const fileChange = (path: string, status: string, additions: number) => ({
  path,
  status,
  patch: "@@ -1,2 +1,3 @@\n-const a = 1;\n+const a = 2;\n",
  binary: false,
  additions,
  deletions: 1,
});

const CODING_STEPS: readonly ChainPart[] = [
  codingStep("ReadFile", { path: "src/routes/+page.svelte" }, {}),
  codingStep("ReadFile", { path: "src/lib/rows/ChainSegmentRow.svelte" }, {}),
  codingStep("SearchFiles", { query: "assistantSegment" }, { matches: [] }),
  codingStep(
    "EditFile",
    { path: "src/lib/rows/ChainSegmentRow.svelte" },
    {
      changes: [fileChange("src/lib/rows/ChainSegmentRow.svelte", "modified", 12)],
      summary: "",
    },
  ),
  codingStep("ListFiles", { path: "src/lib/rows" }, {}),
];

export const STORY_CHAIN_PARTS: readonly ChainPart[] = [
  reasoning(
    "**Tracing the handover**\n\nThe live chain and the persisted chain share a key, so the row keeps its DOM when the step lands.",
  ),
  todos("output-available"),
  ...CODING_STEPS,
];

export const STORY_LIVE_PARTS: readonly ChainPart[] = [
  reasoning("**Reading the row model**\n\nEach turn becomes flat rows."),
  ...CODING_STEPS.slice(0, 3),
  todos("input-available"),
  reasoning("Checking how the virtual list measures a row that grows while it", "streaming"),
];

export const longChainParts = (count: number) =>
  Array.from({ length: count }, (_, index) => {
    const part = STORY_CHAIN_PARTS[index % STORY_CHAIN_PARTS.length] as ChainPart;

    return "toolCallId" in part
      ? ({ ...part, toolCallId: `${part.toolCallId}-${index}` } as ChainPart)
      : part;
  });

export const chainItemRows = (parts: readonly ChainPart[], firstPartIndex = STORY_CHAIN_ANCHOR) =>
  parts.map((part, offset) => {
    const partIndex = firstPartIndex + offset;

    return {
      id: transcriptItemId(STORY_MESSAGE_ID, partIndex),
      partIndex,
      stepIndex: 0,
      type: part.type,
      toolCallId: "toolCallId" in part ? part.toolCallId : null,
      hidden: false,
      preview: projectItemPreview({
        partIndex,
        stepIndex: 0,
        segmentAnchor: STORY_CHAIN_ANCHOR,
        hidden: false,
        part: part as TranscriptPart,
      }),
    };
  });

export const storyLiveItems = (
  parts: readonly ChainPart[],
  firstPartIndex = STORY_CHAIN_ANCHOR,
): LiveItem[] =>
  parts.map((part, offset) => {
    const partIndex = firstPartIndex + offset;

    return {
      key: transcriptItemId(STORY_MESSAGE_ID, partIndex),
      partIndex,
      stepIndex: 0,
      hidden: false,
      part: part as LiveItem["part"],
      preview: projectItemPreview({
        partIndex,
        stepIndex: 0,
        segmentAnchor: STORY_CHAIN_ANCHOR,
        hidden: false,
        part: part as TranscriptPart,
      }),
    };
  });

export const storyRunningTiming = (): TranscriptTiming => ({
  startedAt: NOW_MS - 18_000,
  steps: [{ startedAt: NOW_MS - 18_000, finishedAt: NOW_MS - 9000 }, { startedAt: NOW_MS - 8500 }],
});

export const STORY_SETTLED_TIMING: TranscriptTiming = {
  startedAt: NOW_MS - 120_000,
  finishedAt: NOW_MS - 60_000,
  steps: [{ startedAt: NOW_MS - 120_000, finishedAt: NOW_MS - 78_000 }],
};

interface ChainSummaryOptions {
  itemCount: number;
  complete: boolean;
  durationMs?: number;
  startedAt?: number;
}

export const storyChainSummary = ({
  itemCount,
  complete,
  durationMs,
  startedAt = STORY_SETTLED_TIMING.startedAt,
}: ChainSummaryOptions): TranscriptChainSummary => ({
  complete,
  startedAt,
  ...(durationMs === undefined ? {} : { durationMs }),
  firstStepIndex: 0,
  lastStepIndex: 0,
  chainOrdinal: 0,
  itemCount,
  toolCalls: [],
  connectedSlugs: [],
  questionCount: 0,
});

interface SegmentRowOptions {
  kind: TranscriptSegmentRowKind;
  anchor?: number;
  complete?: boolean;
  live?: boolean;
  part?: TranscriptPart | null;
  summary?: TranscriptChainSummary;
  assistantMessage?: AssistantMessageRow;
}

export const storySegmentRow = ({
  kind,
  anchor = STORY_CHAIN_ANCHOR,
  complete = true,
  live = false,
  part = null,
  summary,
  assistantMessage,
}: SegmentRowOptions): AgentSegmentEventRow => ({
  id: `event-${kind}-${anchor}`,
  sortPath: `story/${anchor}`,
  parentId: "event-turn-story",
  assistantSegmentId: `segment-${kind}-${anchor}`,
  assistantSegment: {
    id: `segment-${kind}-${anchor}`,
    conversationId: STORY_CONVERSATION_ID,
    assistantMessageId: STORY_MESSAGE_ID,
    anchor,
    kind,
    complete,
    firstStepIndex: 0,
    lastStepIndex: 0,
    part,
    summary: summary ?? null,
    ...(assistantMessage === undefined ? {} : { assistantMessage }),
  },
  ...(live ? { live: true, key: `${STORY_MESSAGE_ID}:${anchor}` } : {}),
});

export const storyTurn = (fields: Partial<TurnView> = {}): TurnView => ({
  messageId: STORY_MESSAGE_ID,
  isLatest: true,
  turnActive: false,
  chainsActive: false,
  settled: true,
  continuesBelow: false,
  message: undefined,
  summary: undefined,
  timing: STORY_SETTLED_TIMING,
  startedAt: STORY_SETTLED_TIMING.startedAt,
  revealPending: false,
  streaming: false,
  citations: new Map(),
  attachments: [],
  inlineAttachmentIds: new Set(),
  liveItems: () => [],
  openChainPatch: () => undefined,
  line: () => DEFAULT_WORKING_LINE,
  ...fields,
});

export const storyCore = {
  conversationId: STORY_CONVERSATION_ID,
  turns: { lastAssistantMessageId: STORY_MESSAGE_ID, isAwaitingUser: false, tailRows: [] },
  turnSettled: true,
  latestTurnCompacted: false,
  reactionsEnabled: true,
  turnRewrite: { retryReply: () => Promise.resolve() },
  capabilities: AGENT_CAPABILITIES.reintersect,
} as unknown as ConversationCore;
