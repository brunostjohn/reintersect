import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ConversationTask } from "$lib/components/agents/activity/types";
import type { AgentEventRow, AssistantMessageRow } from "$lib/components/agents/model";
import type { AllParts } from "$lib/components/agents/parts/types";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { Array, Option, Order, Predicate } from "effect";
import { COMPLETE, UNKNOWN } from "$lib/components/agents/storyZero";

export const SUBAGENT_STORY_CONVERSATION_ID = "subagent-conversation-story";

const SUBAGENT_STORY_MESSAGE_ID = "subagent-message-story";

const SUBAGENT_STORY_EVENT_ID = "01KSUBAGENTSTORY0000000000";

const STORY_DURATION_MS = 4 * 60_000;

interface SubagentStoryRowsOptions {
  readonly parts: ReadonlyArray<AllParts>;
  readonly settled: boolean;
  readonly startedAt: number;
}

const bySortPath = Order.mapInput(Order.string, ({ sortPath }: AgentEventRow) => sortPath);

const untimed = (part: AllParts): TranscriptPart =>
  (part.type === "step-start" ? { type: "step-start" } : part) as TranscriptPart;

export const subagentStoryRows = ({ parts, settled, startedAt }: SubagentStoryRowsOptions) => {
  const metadata = {
    timing: {
      startedAt,
      ...(settled ? { finishedAt: startedAt + STORY_DURATION_MS } : {}),
      steps: [],
    },
  };
  const rows = transcriptRows({
    conversationId: SUBAGENT_STORY_CONVERSATION_ID,
    parentEvent: { id: SUBAGENT_STORY_EVENT_ID, sortPath: SUBAGENT_STORY_EVENT_ID },
    message: {
      id: SUBAGENT_STORY_MESSAGE_ID,
      parts: Array.map(parts, untimed),
      metadata,
    },
    settled,
  });
  const assistantMessage: AssistantMessageRow = {
    id: SUBAGENT_STORY_MESSAGE_ID,
    message: { id: SUBAGENT_STORY_MESSAGE_ID, role: "assistant", metadata, parts: [] },
    createdAt: startedAt,
    persistedSteps: rows.message.persistedSteps,
    completedAt: settled ? startedAt + STORY_DURATION_MS : null,
    transcriptSummary: rows.message.transcriptSummary,
    feedback: [],
    reactions: [],
    attachments: [],
  };
  const root: AgentEventRow = {
    id: SUBAGENT_STORY_EVENT_ID,
    sortPath: SUBAGENT_STORY_EVENT_ID,
    parentId: null,
    userMessage: null,
    assistantMessage,
    assistantSegment: null,
  };
  const segments = Array.filterMap(rows.events, (event) =>
    Option.map(
      Array.findFirst(rows.segments, ({ id }) => id === event.assistantSegmentId),
      (segment): AgentEventRow => ({
        ...event,
        assistantSegment: { ...segment, assistantMessage },
      }),
    ),
  );

  return {
    events: Array.sort([root, ...segments], bySortPath),
    items: rows.items,
    details: rows.details,
    segments: rows.segments,
  };
};

type SubagentStoryRows = ReturnType<typeof subagentStoryRows>;

interface SubagentStoryViewOptions {
  readonly tasks: ReadonlyArray<ConversationTask>;
  readonly rows: SubagentStoryRows | undefined;
}

const argOf = (args: unknown, key: string) =>
  Predicate.isRecord(args) && Predicate.isString(args[key]) ? args[key] : undefined;

const complete = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const LOADING: StoryZeroView = { current: undefined, details: UNKNOWN };

const transcriptView = (rows: SubagentStoryRows) => ({
  "ai.conversationMessages": () =>
    complete(Array.filter(rows.events, ({ parentId }) => parentId == null).toReversed()),
  "ai.conversationEvents": (args: unknown) =>
    complete(argOf(args, "dir") === "forward" ? rows.events : rows.events.toReversed()),
  "ai.conversationEventByMessageId": () =>
    complete(rows.events.find(({ assistantMessage }) => assistantMessage != null)),
  "ai.chainItems": (args: unknown) =>
    complete(
      Array.filter(
        rows.items,
        (item) => item.segmentId === argOf(args, "segmentId") && !item.hidden,
      ),
    ),
  "ai.chainItemDetail": (args: unknown) =>
    complete(rows.details.find(({ itemId }) => itemId === argOf(args, "itemId"))),
  "ai.turnTextSegments": () => complete(Array.filter(rows.segments, ({ kind }) => kind === "text")),
});

export const subagentStoryView = ({ tasks, rows }: SubagentStoryViewOptions) => {
  const views: Readonly<Record<string, (args: unknown) => StoryZeroView>> = {
    "ai.conversationTask": (args: unknown) =>
      complete(tasks.find(({ id }) => id === argOf(args, "taskId"))),
    "ai.conversationTasks": () => complete(tasks),
    "ai.conversationRunningTasks": () =>
      complete(Array.filter(tasks, ({ state }) => state === "Running")),
    ...(rows === undefined ? {} : transcriptView(rows)),
  };

  return (queryName: string | undefined, args: unknown): StoryZeroView =>
    queryName !== undefined && Object.hasOwn(views, queryName)
      ? (views[queryName]?.(args) ?? LOADING)
      : LOADING;
};
