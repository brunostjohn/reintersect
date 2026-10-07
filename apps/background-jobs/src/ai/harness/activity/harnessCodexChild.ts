import type { HarnessTaskEventOf } from "./harnessTaskEvents";
import type { CodexChildState, HarnessActivityContext, HarnessTaskState } from "./types";
import { Clock, Effect, HashMap, Option, Ref } from "effect";
import { updateTask } from "./harnessActivityFlush";
import { findAgentTask } from "./harnessActivityState";
import {
  advanceCodexChild,
  applyCodexSnapshot,
  codexChildParts,
  lastCodexReply,
  newCodexChild,
} from "./harnessCodexTranscript";
import { sealSubagentTranscript } from "./harnessSubagentTranscript";
import { endTask } from "./harnessTaskEnd";
import { adoptAgentTask, resumeTask } from "./harnessTaskTracking";

type CodexChildEvent = HarnessTaskEventOf<"CodexChild">;

type CodexChildStatusEvent = HarnessTaskEventOf<"CodexChildStatus">;

type CodexChildSnapshotEvent = HarnessTaskEventOf<"CodexChildSnapshot">;

interface CodexChildRef {
  readonly parentToolCallId: string;
  readonly childThreadId: string;
}

const TRANSCRIBED_METHODS: ReadonlySet<string> = new Set([
  "turn/started",
  "item/started",
  "item/completed",
  "item/agentMessage/delta",
  "item/reasoning/summaryTextDelta",
]);

const ENDED_STATUSES: ReadonlySet<string> = new Set(["idle", "systemError", "notLoaded"]);

const ACTIVE_STATUS = "active";

const FAILED_STATUS = "systemError";

const trackedCodexTask = (
  context: HarnessActivityContext,
  { parentToolCallId, childThreadId }: CodexChildRef,
) =>
  Effect.map(Ref.get(context.tasks), (tasks) =>
    Option.map(
      findAgentTask(tasks, { toolCallId: parentToolCallId, agentId: childThreadId }),
      ({ toolCallId }) => toolCallId,
    ),
  );

const adoptCodexTask = (
  context: HarnessActivityContext,
  { parentToolCallId, childThreadId }: CodexChildRef,
) =>
  adoptAgentTask(context, {
    toolCallId: parentToolCallId,
    agentId: childThreadId,
    codex: Option.some(newCodexChild(false)),
  });

const withCodexChild = (task: HarnessTaskState, codex: CodexChildState): HarnessTaskState => ({
  ...task,
  codex: Option.some(codex),
  transcript: {
    ...task.transcript,
    parts: codexChildParts(codex),
    revision: task.transcript.revision + 1,
  },
});

const markActive =
  (active: boolean) =>
  (task: HarnessTaskState): HarnessTaskState => ({
    ...task,
    codex: Option.map(task.codex, (codex) => ({ ...codex, active })),
  });

const runCodexTask = (context: HarnessActivityContext, child: CodexChildRef) =>
  Effect.gen(function* () {
    const toolCallId = yield* adoptCodexTask(context, child);

    if (Option.isNone(toolCallId)) return toolCallId;

    yield* updateTask(context, { toolCallId: toolCallId.value, update: markActive(true) });
    yield* resumeTask(context, { toolCallId: toolCallId.value, agentId: child.childThreadId });

    return toolCallId;
  });

export const recordCodexChild = (context: HarnessActivityContext, event: CodexChildEvent) =>
  Effect.gen(function* () {
    if (!TRANSCRIBED_METHODS.has(event.method)) return;

    const tracked = yield* trackedCodexTask(context, event);
    const toolCallId = Option.isSome(tracked) ? tracked : yield* runCodexTask(context, event);

    if (Option.isNone(toolCallId)) return;

    yield* updateTask(context, {
      toolCallId: toolCallId.value,
      update: (task) =>
        Option.match(
          Option.flatMap(task.codex, (codex) => advanceCodexChild(codex, event)),
          {
            onNone: () => task,
            onSome: ({ codex, changed }) =>
              changed ? withCodexChild(task, codex) : { ...task, codex: Option.some(codex) },
          },
        ),
    });
  });

const endCodexChild = (context: HarnessActivityContext, event: CodexChildStatusEvent) =>
  Effect.gen(function* () {
    const stopped = yield* Ref.modify(context.tasks, (tasks) =>
      Option.match(
        Option.filter(
          findAgentTask(tasks, {
            toolCallId: event.parentToolCallId,
            agentId: event.childThreadId,
          }),
          ({ codex }) => Option.exists(codex, ({ active }) => active),
        ),
        {
          onNone: () => [Option.none<HarnessTaskState>(), tasks] as const,
          onSome: (task) =>
            [
              Option.some(task),
              HashMap.set(tasks, task.toolCallId, markActive(false)(task)),
            ] as const,
        },
      ),
    );
    const unannounced = Option.flatMap(stopped, (task) =>
      Option.map(
        Option.filter(task.codex, ({ notifies }) => !notifies),
        (codex) => ({ toolCallId: task.toolCallId, codex }),
      ),
    );

    if (Option.isNone(unannounced)) return;

    const failed = event.status === FAILED_STATUS;

    yield* endTask(context, {
      toolCallId: unannounced.value.toolCallId,
      state: failed ? "Failed" : "Completed",
      finishedAt: new Date(yield* Clock.currentTimeMillis),
      summary: failed ? Option.none() : lastCodexReply(unannounced.value.codex),
    });
  });

export const recordCodexChildStatus = (
  context: HarnessActivityContext,
  event: CodexChildStatusEvent,
) =>
  Effect.gen(function* () {
    if (ENDED_STATUSES.has(event.status)) return yield* endCodexChild(context, event);
    if (event.status !== ACTIVE_STATUS) return;

    yield* runCodexTask(context, event);
  });

const replaceTranscript = (task: HarnessTaskState, event: CodexChildSnapshotEvent) =>
  Option.map(task.codex, (codex) => {
    const snapshotted = applyCodexSnapshot(codex, event.turns);
    const parts = codexChildParts(snapshotted);
    const revision = task.transcript.revision + 1;
    const changed = JSON.stringify(parts) !== JSON.stringify(task.transcript.parts);
    const transcript = changed
      ? { ...task.transcript, parts, revision, replacedRevision: revision }
      : task.transcript;

    return { changed, task: { ...task, codex: Option.some(snapshotted), transcript } };
  });

export const recordCodexChildSnapshot = (
  context: HarnessActivityContext,
  event: CodexChildSnapshotEvent,
) =>
  Effect.gen(function* () {
    if (event.truncated === true) {
      return yield* Effect.logInfo("Kept a Codex subagent's live transcript over a cut snapshot", {
        conversationId: context.options.conversationId,
      });
    }

    const tracked = yield* trackedCodexTask(context, event);
    const toolCallId = Option.isSome(tracked) ? tracked : yield* adoptCodexTask(context, event);

    if (Option.isNone(toolCallId)) return;

    const replaced = yield* Ref.modify(context.tasks, (tasks) =>
      Option.match(
        Option.flatMap(HashMap.get(tasks, toolCallId.value), (task) =>
          replaceTranscript(task, event),
        ),
        {
          onNone: () => [Option.none<HarnessTaskState>(), tasks] as const,
          onSome: ({ changed, task }) =>
            [
              Option.some(task).pipe(Option.filter(() => changed)),
              HashMap.set(tasks, task.toolCallId, task),
            ] as const,
        },
      ),
    );
    const ended = Option.flatMap(replaced, ({ end }) => end);

    yield* Option.match(ended, {
      onNone: () => Effect.void,
      onSome: ({ finishedAt }) =>
        sealSubagentTranscript(context, { toolCallId: toolCallId.value, finishedAt }),
    });
  });
