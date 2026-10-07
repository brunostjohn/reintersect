import type {
  CodexChildState,
  HarnessActivityContext,
  HarnessAgentTaskRow,
  HarnessTaskEnd,
  HarnessTaskKind,
  HarnessTaskOutput,
  HarnessTaskState,
} from "./types";
import { Clock, Effect, HashMap, HashSet, Option, Ref } from "effect";
import { bestEffort, updateTask } from "./harnessActivityFlush";
import { aliasTask, findAgentTask, findTaskByRow, newTaskState } from "./harnessActivityState";
import { findHarnessAgentTask, linkHarnessAgent, reviveHarnessTask } from "./harnessAgentRows";
import { appendMainAgentMessage } from "./harnessSubagentParts";
import { upsertHarnessTask } from "./harnessTaskRows";

interface TrackTaskOptions {
  readonly toolCallId: string;
  readonly taskId: Option.Option<string>;
  readonly kind: HarnessTaskKind;
  readonly description: string;
  readonly output: Option.Option<HarnessTaskOutput>;
  readonly codex: Option.Option<CodexChildState>;
  readonly prompt: Option.Option<string>;
}

interface AliasKnownTaskOptions {
  readonly alias: string;
  readonly task: HarnessTaskState;
}

const aliasKnownTask = (context: HarnessActivityContext, { alias, task }: AliasKnownTaskOptions) =>
  Ref.update(context.tasks, aliasTask({ toolCallId: task.toolCallId, alias })).pipe(
    Effect.as(Option.some(task.toolCallId)),
  );

export const trackTask = (context: HarnessActivityContext, options: TrackTaskOptions) =>
  Effect.gen(function* () {
    const { conversationId } = context.options;
    const { toolCallId, taskId, kind, description, output, codex, prompt } = options;
    const assistantMessageId = yield* Ref.get(context.options.assistantMessageId);

    const rowId = yield* upsertHarnessTask({
      conversationId,
      assistantMessageId,
      toolCallId,
      kind,
      description,
      harnessAgentId: Option.filter(taskId, () => kind === "Subagent"),
    }).pipe(bestEffort("Failed to record a harness task", { conversationId, kind }));

    if (Option.isNone(rowId)) return Option.none<string>();

    const known = findTaskByRow(yield* Ref.get(context.tasks), rowId.value);

    if (Option.isSome(known)) {
      return yield* aliasKnownTask(context, { alias: toolCallId, task: known.value });
    }

    const task = newTaskState({ toolCallId, taskId, rowId: rowId.value, kind, output });

    yield* Ref.update(context.tasks, (tasks) =>
      HashMap.set(tasks, toolCallId, {
        ...task,
        codex,
        transcript: Option.match(prompt, {
          onNone: () => task.transcript,
          onSome: (text) => appendMainAgentMessage(task.transcript, text),
        }),
      }),
    );

    return Option.some(toolCallId);
  });

const endOfRow = (row: HarnessAgentTaskRow, now: number): Option.Option<HarnessTaskEnd> =>
  row.state === "Running"
    ? Option.none()
    : Option.some({
        state: row.state === "Completed" || row.state === "Failed" ? row.state : "Cancelled",
        finishedAt: row.finishedAt ?? new Date(now),
        persisted: true,
      });

interface AdoptAgentTaskOptions {
  readonly toolCallId: string;
  readonly agentId: string;
  readonly codex: Option.Option<CodexChildState>;
}

export const adoptAgentTask = (context: HarnessActivityContext, options: AdoptAgentTaskOptions) =>
  Effect.gen(function* () {
    const { conversationId } = context.options;
    const { toolCallId, agentId, codex } = options;

    const tracked = findAgentTask(yield* Ref.get(context.tasks), { toolCallId, agentId });

    if (Option.isSome(tracked)) {
      return yield* aliasKnownTask(context, { alias: toolCallId, task: tracked.value });
    }

    if (HashSet.has(yield* Ref.get(context.agentLookups), agentId)) return Option.none<string>();

    const lookup = yield* findHarnessAgentTask({ conversationId, harnessAgentId: agentId }).pipe(
      bestEffort("Failed to find a harness agent's task", { conversationId }),
    );

    yield* Ref.update(context.agentLookups, HashSet.add(agentId)).pipe(
      Effect.when(() => Option.isSome(lookup)),
    );

    const row = Option.flatten(lookup);

    if (Option.isNone(row)) return Option.none<string>();

    const known = findTaskByRow(yield* Ref.get(context.tasks), row.value.id);

    if (Option.isSome(known)) {
      return yield* aliasKnownTask(context, { alias: toolCallId, task: known.value });
    }

    const now = yield* Clock.currentTimeMillis;
    const key = `${toolCallId}:${agentId}`;
    const task = newTaskState({
      toolCallId: key,
      taskId: Option.some(agentId),
      rowId: row.value.id,
      kind: "Subagent",
      output: Option.none(),
    });

    yield* Ref.update(context.tasks, (tasks) =>
      HashMap.set(tasks, key, {
        ...task,
        aliases: HashSet.make(toolCallId),
        end: endOfRow(row.value, now),
        codex,
      }),
    );

    return Option.some(key);
  });

interface ResumeTaskOptions {
  readonly toolCallId: string;
  readonly agentId: string;
}

export const resumeTask = (context: HarnessActivityContext, options: ResumeTaskOptions) =>
  Effect.gen(function* () {
    const { conversationId } = context.options;
    const { toolCallId, agentId } = options;

    const task = HashMap.get(yield* Ref.get(context.tasks), toolCallId);

    if (Option.isNone(task)) return;

    const { rowId, taskId, end } = task.value;
    const annotations = { conversationId, taskId: rowId };

    yield* updateTask(context, {
      toolCallId,
      update: (current) => ({ ...current, taskId: Option.some(agentId), end: Option.none() }),
    });
    yield* linkHarnessAgent({ rowId, harnessAgentId: agentId }).pipe(
      bestEffort("Failed to link a harness agent to its task", annotations),
      Effect.when(() => Option.isNone(taskId)),
    );
    yield* reviveHarnessTask(rowId).pipe(
      bestEffort("Failed to resume a harness task", annotations),
      Effect.when(() => Option.isSome(end)),
    );
  });
