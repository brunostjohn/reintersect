import type { TranscriptTierRows } from "@reintersect/database/agentTranscript";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { AgentUIMessage } from "#exports/ai/index";
import type { OpenedSubagentConversation, SubagentConversationRef, SubagentPart } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { pendingTurnRows } from "@reintersect/database/agentTranscript";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Option, Schema } from "effect";
import { createTranscriptRows, loadAssistantTranscriptRows } from "#ai/transcript/index";

export class SubagentConversationTakenError extends Schema.TaggedError<SubagentConversationTakenError>()(
  "SubagentConversationTakenError",
  { taskId: Schema.String },
) {}

export const SUBAGENT_TASK_SELECT = {
  id: true,
  description: true,
  startedAt: true,
  subagentConversationId: true,
  conversation: {
    select: {
      id: true,
      memberId: true,
      organizationId: true,
      conversationType: true,
      modelProvider: true,
      modelId: true,
      reasoningEffort: true,
    },
  },
} satisfies Prisma.MemberAgentConversationTaskSelect;

type SubagentTask = Prisma.MemberAgentConversationTaskGetPayload<{
  select: typeof SUBAGENT_TASK_SELECT;
}>;

interface SubagentMessageOptions {
  readonly conversation: SubagentConversationRef;
  readonly parts: ReadonlyArray<SubagentPart>;
  readonly finishedAt: Option.Option<number>;
}

export const subagentMessage = ({
  conversation,
  parts,
  finishedAt,
}: SubagentMessageOptions): AgentUIMessage => ({
  id: conversation.messageId,
  role: "assistant",
  metadata: {
    timing: {
      startedAt: conversation.startedAt,
      ...Option.match(finishedAt, { onNone: () => ({}), onSome: (at) => ({ finishedAt: at }) }),
      steps: [],
    },
  },
  parts: parts as AgentUIMessage["parts"],
});

export const newSubagentConversationRef = (startedAt: Date) => {
  const eventId = createUlid(startedAt.getTime());

  return {
    conversationId: createId(),
    messageId: createId(),
    startedAt: startedAt.getTime(),
    parentEvent: { id: eventId, sortPath: eventId },
  };
};

type NewSubagentConversationRef = ReturnType<typeof newSubagentConversationRef>;

interface InsertSubagentConversationOptions {
  readonly task: SubagentTask;
  readonly ref: NewSubagentConversationRef;
  readonly message: Omit<
    Prisma.MemberAgentConversationAssistantMessageCreateWithoutConversationInput,
    "id"
  >;
  readonly rows: TranscriptTierRows;
}

export const insertSubagentConversation = Effect.fn("harness.activity.insertSubagentConversation")(
  function* ({ task, ref, message, rows }: InsertSubagentConversationOptions) {
    const db = yield* PrismaService;

    const { conversation } = task;
    const model = {
      modelProvider: conversation.modelProvider,
      modelId: conversation.modelId,
      reasoningEffort: conversation.reasoningEffort,
    };

    yield* db.memberAgentConversation.create({
      data: {
        id: ref.conversationId,
        parentId: conversation.id,
        memberId: conversation.memberId,
        organizationId: conversation.organizationId,
        conversationType: conversation.conversationType,
        title: task.description,
        ...model,
        eventCount: 1,
        messageCount: 1,
        lastMessageAt: task.startedAt,
        createdAt: task.startedAt,
        assistantMessages: { create: { id: ref.messageId, ...message, ...model } },
      },
      select: { id: true },
    });
    yield* db.memberAgentConversationEvent.create({
      data: {
        id: ref.parentEvent.id,
        conversationId: ref.conversationId,
        sortPath: ref.parentEvent.sortPath,
        assistantMessageId: ref.messageId,
      },
      select: { id: true },
    });
    yield* createTranscriptRows(rows);

    const linked = yield* db.memberAgentConversationTask.updateMany({
      where: { id: task.id, subagentConversationId: null },
      data: { subagentConversationId: ref.conversationId },
    });

    if (linked.count === 0) return yield* new SubagentConversationTakenError({ taskId: task.id });
  },
);

const storedSubagentConversation = Effect.fn("harness.activity.storedSubagentConversation")(
  function* (conversationId: string, startedAt: Date) {
    const db = yield* PrismaService;

    const message = yield* db.memberAgentConversationAssistantMessage.findFirstOrThrow({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    const stored = yield* loadAssistantTranscriptRows({ conversationId, messageId: message.id });

    return {
      conversationId,
      messageId: message.id,
      startedAt: startedAt.getTime(),
      storedParts: stored.message.parts,
    } satisfies OpenedSubagentConversation;
  },
);

export const openSubagentConversation = Effect.fn("harness.activity.openSubagentConversation")(
  function* (rowId: string) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ "harness.task.id": rowId });

    const found = yield* db.memberAgentConversationTask
      .findUnique({ where: { id: rowId }, select: SUBAGENT_TASK_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(found)) return Option.none<OpenedSubagentConversation>();

    const task = found.value;

    if (task.subagentConversationId !== null) {
      return yield* storedSubagentConversation(task.subagentConversationId, task.startedAt).pipe(
        Effect.map(Option.some),
      );
    }

    const ref = newSubagentConversationRef(task.startedAt);
    const rows = pendingTurnRows({
      conversationId: ref.conversationId,
      parentEvent: ref.parentEvent,
      messageId: ref.messageId,
      startedAt: ref.startedAt,
    });

    yield* db.$transaction(
      insertSubagentConversation({
        task,
        ref,
        rows,
        message: {
          message: {
            id: ref.messageId,
            role: "assistant",
            metadata: { timing: { startedAt: ref.startedAt, steps: [] } },
            parts: [],
          },
          ...rows.message,
        },
      }),
    );

    return Option.some<OpenedSubagentConversation>({
      conversationId: ref.conversationId,
      messageId: ref.messageId,
      startedAt: ref.startedAt,
      storedParts: [],
    });
  },
);
