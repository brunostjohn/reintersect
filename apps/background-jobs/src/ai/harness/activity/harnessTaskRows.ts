import type {
  HarnessActivityWrite,
  HarnessTaskEndState,
  HarnessTaskKind,
  HarnessTaskOutputChunk,
  HarnessTaskSettledState,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import {
  AGENT_TASK_DESCRIPTION_LIMIT,
  AGENT_TASK_SUMMARY_LIMIT,
} from "#exports/services/agentTasks";

const HARNESS_TASK_KINDS: HarnessTaskKind[] = [
  "Subagent",
  "BackgroundCommand",
  "Monitor",
  "Command",
];

interface UpsertHarnessTaskOptions {
  readonly conversationId: string;
  readonly assistantMessageId: string;
  readonly toolCallId: string;
  readonly kind: HarnessTaskKind;
  readonly description: string;
  readonly harnessAgentId: Option.Option<string>;
}

export const upsertHarnessTask = Effect.fn("harness.activity.upsertTask")(function* ({
  conversationId,
  assistantMessageId,
  toolCallId,
  kind,
  description,
  harnessAgentId,
}: UpsertHarnessTaskOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "conversation.id": conversationId,
    "harness.task.kind": kind,
  });

  const startedAt = new Date(yield* Clock.currentTimeMillis);
  const agent = Option.match(harnessAgentId, {
    onNone: () => ({}),
    onSome: (id) => ({ harnessAgentId: id }),
  });
  const row = yield* db.memberAgentConversationTask.upsert({
    where: { conversationId_toolCallId: { conversationId, toolCallId } },
    create: {
      conversationId,
      toolCallId,
      assistantMessageId,
      kind,
      commandId: null,
      description: description.slice(0, AGENT_TASK_DESCRIPTION_LIMIT),
      startedAt,
      ...agent,
    },
    update: agent,
    select: { id: true },
  });

  return row.id;
});

interface EndHarnessTaskOptions {
  readonly rowId: string;
  readonly state: HarnessTaskEndState;
  readonly finishedAt: Date;
  readonly summary: Option.Option<string>;
  readonly activity: Option.Option<string>;
}

export const endHarnessTask = Effect.fn("harness.activity.endTask")(function* ({
  rowId,
  state,
  finishedAt,
  summary,
  activity,
}: EndHarnessTaskOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "harness.task.state": state });

  yield* db.memberAgentConversationTask.updateMany({
    where: { id: rowId, state: "Running" },
    data: {
      state,
      finishedAt,
      ...Option.match(summary, {
        onNone: () => ({}),
        onSome: (text) => ({ summary: text.slice(0, AGENT_TASK_SUMMARY_LIMIT) }),
      }),
      ...Option.match(activity, { onNone: () => ({}), onSome: (line) => ({ activity: line }) }),
    },
  });
});

interface SummarizeHarnessTaskOptions {
  readonly rowId: string;
  readonly summary: string;
}

export const summarizeHarnessTask = Effect.fn("harness.activity.summarizeTask")(function* ({
  rowId,
  summary,
}: SummarizeHarnessTaskOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask.updateMany({
    where: { id: rowId },
    data: { summary: summary.slice(0, AGENT_TASK_SUMMARY_LIMIT) },
  });
});

interface UpdateHarnessTaskKindOptions {
  readonly rowId: string;
  readonly kind: HarnessTaskKind;
}

export const updateHarnessTaskKind = Effect.fn("harness.activity.updateTaskKind")(function* ({
  rowId,
  kind,
}: UpdateHarnessTaskKindOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask.updateMany({
    where: { id: rowId, state: "Running", commandId: null },
    data: { kind },
  });
});

export const writeHarnessTaskActivity = Effect.fn("harness.activity.writeActivity")(function* ({
  rowId,
  activity,
}: HarnessActivityWrite) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask.updateMany({ where: { id: rowId }, data: { activity } });
});

interface AppendHarnessTaskOutputOptions {
  readonly rowId: string;
  readonly chunks: ReadonlyArray<HarnessTaskOutputChunk>;
}

export const appendHarnessTaskOutput = Effect.fn("harness.activity.appendOutput")(function* ({
  rowId,
  chunks,
}: AppendHarnessTaskOutputOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "harness.task.chunks": chunks.length });

  yield* db.memberAgentConversationTaskOutputChunk.createMany({
    data: Array.map(chunks, ({ cursor, content }) => ({
      taskId: rowId,
      cursor,
      stream: "Stdout" as const,
      content,
    })),
  });
});

interface SettleRunningHarnessTasksOptions {
  readonly conversationId: string;
  readonly state: HarnessTaskSettledState;
}

export const settleRunningHarnessTasks = Effect.fn("harness.activity.settleRunning")(function* ({
  conversationId,
  state,
}: SettleRunningHarnessTasksOptions) {
  const db = yield* PrismaService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);
  const settled = yield* db.memberAgentConversationTask.updateMany({
    where: { conversationId, kind: { in: HARNESS_TASK_KINDS }, state: "Running", commandId: null },
    data: { state, finishedAt },
  });

  yield* Effect.annotateCurrentSpan({
    "conversation.id": conversationId,
    "harness.task.state": state,
    "harness.tasks.settled": settled.count,
  });
});

export const markHarnessTasksLost = (conversationId: string) =>
  settleRunningHarnessTasks({ conversationId, state: "Lost" });
