import type { AgentTaskPartChunkPartsPayload } from "@reintersect/database";
import type {
  HarnessActivityWrite,
  HarnessTaskEndState,
  HarnessTaskKind,
  HarnessTaskOutputChunk,
  HarnessTaskPartsChunk,
  HarnessTaskSettledState,
  SubagentPart,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import {
  AGENT_TASK_DESCRIPTION_LIMIT,
  AGENT_TASK_SUMMARY_LIMIT,
} from "#exports/services/agentTasks";

const HARNESS_TASK_KINDS: HarnessTaskKind[] = ["Subagent", "BackgroundCommand"];

const ESCAPED_NUL = /(?<!\\)((?:\\\\)*)\\u0000/gu;

const withoutNul = (parts: ReadonlyArray<SubagentPart>): AgentTaskPartChunkPartsPayload =>
  JSON.parse(JSON.stringify(parts).replace(ESCAPED_NUL, "$1"));

interface UpsertHarnessTaskOptions {
  readonly conversationId: string;
  readonly assistantMessageId: string;
  readonly toolCallId: string;
  readonly kind: HarnessTaskKind;
  readonly description: string;
}

export const upsertHarnessTask = Effect.fn("harness.activity.upsertTask")(function* ({
  conversationId,
  assistantMessageId,
  toolCallId,
  kind,
  description,
}: UpsertHarnessTaskOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "conversation.id": conversationId,
    "harness.task.kind": kind,
  });

  const startedAt = new Date(yield* Clock.currentTimeMillis);
  const row = yield* db.memberAgentConversationTask.upsert({
    where: { conversationId_toolCallId: { conversationId, toolCallId } },
    create: {
      conversationId,
      toolCallId,
      assistantMessageId,
      kind,
      description: description.slice(0, AGENT_TASK_DESCRIPTION_LIMIT),
      startedAt,
    },
    update: {},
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

export const writeHarnessTaskActivity = Effect.fn("harness.activity.writeActivity")(function* ({
  rowId,
  activity,
}: HarnessActivityWrite) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask.updateMany({ where: { id: rowId }, data: { activity } });
});

export const appendHarnessTaskParts = Effect.fn("harness.activity.appendParts")(function* ({
  rowId,
  cursor,
  parts,
}: HarnessTaskPartsChunk) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "harness.task.cursor": cursor,
    "harness.task.parts": parts.length,
  });

  yield* db.memberAgentConversationTaskPartChunk.create({
    data: { taskId: rowId, cursor, parts: withoutNul(parts) },
    select: { id: true },
  });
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
    where: { conversationId, kind: { in: HARNESS_TASK_KINDS }, state: "Running" },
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
