import type {
  HarnessActivityContext,
  HarnessSubagentConversation,
  HarnessTaskState,
  SubagentConversationOpening,
} from "./types";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, HashMap, Match, Option, Ref } from "effect";
import { redactTranscriptParts } from "#ai/harness/harnessRedaction";
import { makeTranscriptWriter } from "#ai/transcript/index";
import { bestEffort } from "./harnessActivityFlush";
import {
  attachSubagentConversation,
  markTranscriptUnavailable,
  markTranscriptWritten,
  transcriptBehind,
  transcriptsBehind,
} from "./harnessActivityState";
import { openSubagentConversation, subagentMessage } from "./harnessSubagentConversation";

const SUBAGENT_STREAM_PREFIX = "subagent";

const UNAVAILABLE: SubagentConversationOpening = { _tag: "Unavailable" };

const RETRY: SubagentConversationOpening = { _tag: "Retry" };

const NO_CONVERSATION = Option.none<HarnessSubagentConversation>();

const currentConversation = (context: HarnessActivityContext, toolCallId: string) =>
  Effect.map(Ref.get(context.tasks), (tasks) =>
    Option.flatMap(HashMap.get(tasks, toolCallId), (task) => task.subagentConversation),
  );

const openingFor = (context: HarnessActivityContext, task: HarnessTaskState) => {
  const annotations = { conversationId: context.options.conversationId, taskId: task.rowId };
  const unreadable = (cause: unknown) =>
    Effect.logWarning("Could not reopen a subagent conversation", { cause, ...annotations }).pipe(
      Effect.as(UNAVAILABLE),
    );

  return openSubagentConversation(task.rowId).pipe(
    Effect.map(
      Option.match({
        onNone: () => UNAVAILABLE,
        onSome: (opened): SubagentConversationOpening => ({ _tag: "Opened", opened }),
      }),
    ),
    Effect.catchTags({
      AssistantTranscriptIncompleteError: unreadable,
      PrismaRecordNotFoundError: unreadable,
      SubagentConversationTakenError: () => Effect.succeed(RETRY),
    }),
    bestEffort("Failed to open a subagent conversation", annotations),
    Effect.map(Option.getOrElse(() => RETRY)),
  );
};

const subagentConversationOf = (context: HarnessActivityContext, task: HarnessTaskState) =>
  Effect.gen(function* () {
    if (Option.isSome(task.subagentConversation)) return task.subagentConversation;

    const opening = yield* openingFor(context, task);

    return yield* Match.value(opening).pipe(
      Match.tagsExhaustive({
        Retry: () => Effect.succeed(NO_CONVERSATION),
        Unavailable: () =>
          Ref.update(context.tasks, markTranscriptUnavailable(task.toolCallId)).pipe(
            Effect.as(NO_CONVERSATION),
          ),
        Opened: ({ opened }) =>
          Effect.gen(function* () {
            const writer = yield* makeTranscriptWriter({
              conversationId: opened.conversationId,
              streamId: `${SUBAGENT_STREAM_PREFIX}:${task.rowId}`,
            });

            yield* writer
              .reopen(opened.messageId)
              .pipe(Effect.when(() => opened.storedParts.length > 0));
            yield* Ref.update(
              context.tasks,
              attachSubagentConversation({ toolCallId: task.toolCallId, opened, writer }),
            );

            return yield* currentConversation(context, task.toolCallId);
          }),
      }),
    );
  });

const writeSubagentTranscript = (context: HarnessActivityContext, toolCallId: string) =>
  Effect.gen(function* () {
    const behind = Option.filter(
      HashMap.get(yield* Ref.get(context.tasks), toolCallId),
      transcriptBehind,
    );

    if (Option.isNone(behind)) return;

    const conversation = yield* subagentConversationOf(context, behind.value);
    const task = HashMap.get(yield* Ref.get(context.tasks), toolCallId);

    if (Option.isNone(conversation) || Option.isNone(task)) return;

    const { writer, messageId, sealed, writtenRevision } = conversation.value;
    const { revision, replacedRevision } = task.value.transcript;
    const parts = redactTranscriptParts(task.value.transcript.parts, context.options.secrets);

    yield* writer
      .reopen(messageId)
      .pipe(Effect.when(() => sealed || replacedRevision > writtenRevision));
    yield* writer.step(
      subagentMessage({ conversation: conversation.value, parts, finishedAt: Option.none() }),
    );
    yield* Ref.update(
      context.tasks,
      markTranscriptWritten({ toolCallId, revision, sealed: false }),
    );
  });

export const flushSubagentTranscripts = (context: HarnessActivityContext) =>
  Effect.gen(function* () {
    const behind = transcriptsBehind(yield* Ref.get(context.tasks));

    yield* Effect.forEach(
      behind,
      ({ toolCallId, rowId }) =>
        writeSubagentTranscript(context, toolCallId).pipe(
          logAndIgnoreFailure({
            label: "Failed to write a subagent transcript",
            context: { conversationId: context.options.conversationId, taskId: rowId },
          }),
        ),
      { discard: true },
    );
  }).pipe(context.flushLock.withPermits(1));

interface SealOneOptions {
  readonly toolCallId: string;
  readonly finishedAt: number;
}

const sealOne = (context: HarnessActivityContext, { toolCallId, finishedAt }: SealOneOptions) =>
  Effect.gen(function* () {
    yield* writeSubagentTranscript(context, toolCallId);

    const task = HashMap.get(yield* Ref.get(context.tasks), toolCallId);
    const conversation = Option.flatMap(task, ({ subagentConversation }) => subagentConversation);

    if (Option.isNone(task) || Option.isNone(conversation)) return;

    const { revision } = task.value.transcript;
    const parts = redactTranscriptParts(task.value.transcript.parts, context.options.secrets);

    yield* conversation.value.writer
      .seal(
        subagentMessage({
          conversation: conversation.value,
          parts,
          finishedAt: Option.some(finishedAt),
        }),
      )
      .pipe(
        Effect.zipRight(
          Ref.update(context.tasks, markTranscriptWritten({ toolCallId, revision, sealed: true })),
        ),
        Effect.catchTag("TranscriptSealFailure", (failure) =>
          Effect.logWarning("Failed to seal a subagent transcript", {
            conversationId: context.options.conversationId,
            taskId: task.value.rowId,
            reason: failure.reason,
          }),
        ),
      );
  }).pipe(
    logAndIgnoreFailure({
      label: "Failed to seal a subagent transcript",
      context: { conversationId: context.options.conversationId, toolCallId },
    }),
  );

interface SealSubagentTranscriptOptions {
  readonly toolCallId: string;
  readonly finishedAt: Date;
}

export const sealSubagentTranscript = (
  context: HarnessActivityContext,
  { toolCallId, finishedAt }: SealSubagentTranscriptOptions,
) =>
  sealOne(context, { toolCallId, finishedAt: finishedAt.getTime() }).pipe(
    context.flushLock.withPermits(1),
  );

export const sealSubagentTranscripts = (context: HarnessActivityContext) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const tasks = yield* Ref.get(context.tasks);

    const subagents = HashMap.filter(tasks, ({ kind }) => kind === "Subagent");

    yield* Effect.forEach(
      HashMap.values(subagents),
      ({ toolCallId, end }) =>
        sealOne(context, {
          toolCallId,
          finishedAt: Option.match(end, {
            onNone: () => now,
            onSome: ({ finishedAt }) => finishedAt.getTime(),
          }),
        }),
      { discard: true },
    );
  }).pipe(context.flushLock.withPermits(1));
