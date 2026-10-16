import type { HarnessActivityContext, HarnessToolCall, HarnessToolResult } from "./types";
import { Buffer } from "node:buffer";
import {
  commandReads,
  commandWaits,
  unwrapShellCommand,
} from "@reintersect/database/agentTranscript";
import { redactExactValues } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Match, Option, Ref, Schema, String } from "effect";
import { bestEffort, noteTaskActivity } from "./harnessActivityFlush";
import { findTask } from "./harnessActivityState";
import { endTask } from "./harnessTaskEnd";
import { emptyTaskOutput, nextTaskOutput } from "./harnessTaskOutput";
import { appendHarnessTaskOutput } from "./harnessTaskRows";
import { trackTask } from "./harnessTaskTracking";

const CommandInput = Schema.Struct({
  command: Schema.String,
  description: Schema.optionalWith(Schema.String, { nullable: true }),
  run_in_background: Schema.optionalWith(Schema.Boolean, { nullable: true }),
  commandActions: Schema.optional(Schema.Unknown),
});

const CommandToolInput = Schema.Union(CommandInput, Schema.parseJson(CommandInput));

const CommandOutput = Schema.Struct({
  status: Schema.optional(Schema.String),
  exitCode: Schema.optional(Schema.NullOr(Schema.Number)),
  interrupted: Schema.optional(Schema.Boolean),
  output: Schema.optional(Schema.String),
  stdout: Schema.optional(Schema.String),
  stderr: Schema.optional(Schema.String),
  backgroundTaskId: Schema.optional(Schema.NullOr(Schema.String)),
});

const CommandError = Schema.Union(Schema.String, Schema.Struct({ message: Schema.String }));

const foregroundCommand = ({ toolName, input }: HarnessToolCall) =>
  Schema.decodeUnknownOption(CommandToolInput)(input).pipe(
    Option.filter(
      ({ command, run_in_background }) =>
        toolName === "bash" && run_in_background !== true && String.isNonEmpty(command.trim()),
    ),
  );

export const noteForegroundCommand = (context: HarnessActivityContext, call: HarnessToolCall) =>
  Effect.gen(function* () {
    const input = foregroundCommand(call);

    if (Option.isNone(input)) return;

    const command = unwrapShellCommand(input.value.command);
    const kind = commandWaits(input.value.command) ? "Monitor" : "Command";

    if (kind === "Command" && Option.isSome(commandReads(input.value, command))) return;

    const known = findTask(yield* Ref.get(context.tasks), { toolCallId: call.toolCallId });

    if (Option.isSome(known)) return;

    const description = Option.fromNullable(input.value.description).pipe(
      Option.filter((text) => String.isNonEmpty(text.trim())),
      Option.getOrElse(() => command),
    );

    yield* trackTask(context, {
      toolCallId: call.toolCallId,
      taskId: Option.none(),
      kind,
      description: redactExactValues(description, context.options.secrets),
      output: Option.none(),
      codex: Option.none(),
      prompt: Option.none(),
    });
  });

const commandEndState = (result: HarnessToolResult, output: typeof CommandOutput.Type) => {
  if (output.interrupted === true || output.exitCode === 130 || output.exitCode === 143) {
    return Option.some("Cancelled" as const);
  }

  return Match.value(output.status).pipe(
    Match.when(Match.is("interrupted", "cancelled", "canceled", "killed", "stopped"), () =>
      Option.some("Cancelled" as const),
    ),
    Match.when(
      () => result.type === "tool-error",
      () => Option.some("Failed" as const),
    ),
    Match.when(
      Match.is(
        "failed",
        "timedOut",
        "timeout",
        "timed_out",
        "outputLimitExceeded",
        "output_limit_exceeded",
      ),
      () => Option.some("Failed" as const),
    ),
    Match.when(
      (status) => status !== undefined && status !== "completed",
      () => Option.none(),
    ),
    Match.when(
      (status) => status === "failed" || (output.exitCode != null && output.exitCode !== 0),
      () => Option.some("Failed" as const),
    ),
    Match.when(
      (status) =>
        status === "completed" ||
        output.exitCode === 0 ||
        (output.interrupted === false &&
          (output.stdout !== undefined || output.stderr !== undefined)),
      () => Option.some("Completed" as const),
    ),
    Match.orElse(() => Option.none()),
  );
};

const commandResultText = (result: HarnessToolResult, output: typeof CommandOutput.Type) => {
  const error = Schema.decodeUnknownOption(CommandError)(result.error ?? result.output).pipe(
    Option.map((value) => (typeof value === "string" ? value : value.message)),
    Option.getOrElse(() => ""),
  );

  return Array.filter(
    [output.output ?? "", output.stdout ?? "", output.stderr ?? "", error],
    String.isNonEmpty,
  ).join("\n");
};

export const noteForegroundCommandResult = (
  context: HarnessActivityContext,
  result: HarnessToolResult,
) =>
  Effect.gen(function* () {
    if (result.preliminary === true || Option.isNone(foregroundCommand(result))) return;

    const task = findTask(yield* Ref.get(context.tasks), { toolCallId: result.toolCallId });

    if (Option.isNone(task)) return;
    if (!Array.contains(["Monitor", "Command"], task.value.kind)) return;
    if (Option.isSome(task.value.end)) return;
    if (Option.isSome(task.value.taskId)) return;

    const output = Option.getOrElse(Schema.decodeUnknownOption(CommandOutput)(result.output), () =>
      CommandOutput.make({}),
    );

    if (output.backgroundTaskId) return;

    const state = commandEndState(result, output);

    if (Option.isNone(state)) return;

    const content = commandResultText(result, output);
    const final = nextTaskOutput({
      output: emptyTaskOutput(""),
      slice: { content, size: Buffer.byteLength(content) },
      secrets: context.options.secrets,
      final: true,
    });
    const { toolCallId, rowId } = task.value;

    yield* appendHarnessTaskOutput({ rowId, chunks: final.chunks }).pipe(
      bestEffort("Failed to record harness command output", {
        conversationId: context.options.conversationId,
        taskId: rowId,
      }),
      Effect.when(() => Array.isNonEmptyReadonlyArray(final.chunks)),
    );
    yield* Option.match(final.lastLine, {
      onNone: () => Effect.void,
      onSome: (text) => noteTaskActivity(context, { toolCallId, text }),
    });
    yield* endTask(context, {
      toolCallId,
      state: state.value,
      finishedAt: new Date(yield* Clock.currentTimeMillis),
      summary: final.lastLine,
    });
  });
