import type { AgentToolTiming } from "@reintersect/background-jobs/ai";
import type { CommandOutput } from "$lib/components/agents/parts/codingActivity";
import type { ViewChainPart } from "$lib/components/agents/parts/types";
import type { HarnessCommandResult, HarnessToolContext, HarnessToolPart } from "./types";
import { commandWaits, unwrapShellCommand } from "@reintersect/database/agentTranscript";
import { Array, Option, pipe, Schema, Struct } from "effect";
import { harnessCodingPart } from "./harnessCodingPart";
import { readCommandParts } from "./harnessReadCommands";
import { harnessStepPart } from "./harnessSteps";

const CommandInput = Schema.Struct({
  command: Schema.String,
  description: Schema.optional(Schema.String),
  run_in_background: Schema.optional(Schema.Boolean),
});

const ClaudeCommandOutput = Schema.Struct({
  interrupted: Schema.Boolean,
  stdout: Schema.optional(Schema.String),
  stderr: Schema.optional(Schema.String),
  isImage: Schema.optional(Schema.Boolean),
});

const CodexCommandOutput = Schema.Struct({
  status: Schema.String,
  exitCode: Schema.optional(Schema.NullOr(Schema.Number)),
  output: Schema.optional(Schema.String),
});

const BareCommandOutput = Schema.Struct({
  exitCode: Schema.Number,
  stdout: Schema.optional(Schema.String),
});

const BackgroundTask = Schema.Struct({ backgroundTaskId: Schema.String });

type CommandInput = typeof CommandInput.Type;

type RunCommandInput = ReturnType<typeof runCommandInput>;

interface CommandOutputOptions {
  readonly part: HarnessToolPart;
  readonly command: string;
  readonly result: HarnessCommandResult;
  readonly timing: AgentToolTiming | undefined;
}

interface FinishedCommandOptions {
  readonly part: HarnessToolPart;
  readonly input: RunCommandInput;
  readonly result: HarnessCommandResult;
  readonly timing: AgentToolTiming | undefined;
}

interface RunCommandPartOptions extends HarnessToolContext {
  readonly input: CommandInput | undefined;
}

const EXIT_CODE = /Exit code:? (\d+)/u;

const STOPPED: HarnessCommandResult = { status: "cancelled" };

const UNTIMED = new Date(0).toISOString();

const textOutput = (output: string | undefined) => (output === undefined ? {} : { output });

const exitCodeOf = (exitCode: number | null | undefined) =>
  exitCode === null || exitCode === undefined ? {} : { exitCode };

const joinedOutput = (stdout: string | undefined, stderr: string | undefined) =>
  stdout === undefined && stderr === undefined
    ? undefined
    : Array.filter([stdout ?? "", stderr ?? ""], (stream) => stream.length > 0).join("\n");

const failedResult = (errorText: string): HarnessCommandResult => ({
  status: "failed",
  ...pipe(
    Option.fromNullable(EXIT_CODE.exec(errorText)?.[1]),
    Option.match({ onNone: () => ({}), onSome: (code) => ({ exitCode: Number(code) }) }),
  ),
  output: errorText,
});

const claudeResult = (output: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(ClaudeCommandOutput)(output),
    ({ stdout, stderr, interrupted, isImage }): HarnessCommandResult => ({
      status: interrupted ? "cancelled" : "completed",
      ...(interrupted ? {} : { exitCode: 0 }),
      ...(isImage === true ? {} : textOutput(joinedOutput(stdout, stderr))),
    }),
  );

const codexResult = (output: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(CodexCommandOutput)(output),
    ({ exitCode, output: text, status }): HarnessCommandResult => ({
      status: status === "completed" ? "completed" : "failed",
      ...exitCodeOf(exitCode),
      ...textOutput(text),
    }),
  );

const bareResult = (output: unknown) =>
  Option.map(
    Schema.decodeUnknownOption(BareCommandOutput)(output),
    ({ exitCode, stdout }): HarnessCommandResult => ({
      status: exitCode === 0 ? "completed" : "failed",
      exitCode,
      ...textOutput(stdout),
    }),
  );

const commandResult = (part: HarnessToolPart) => {
  if (part.state === "output-error") return Option.some(failedResult(part.errorText ?? ""));
  if (part.state !== "output-available") return Option.none();

  return pipe(
    claudeResult(part.output),
    Option.orElse(() => codexResult(part.output)),
    Option.orElse(() => bareResult(part.output)),
  );
};

const commandTimes = (timing: AgentToolTiming | undefined) =>
  timing?.finishedAt === undefined
    ? { startedAt: UNTIMED, finishedAt: UNTIMED }
    : {
        startedAt: new Date(timing.startedAt).toISOString(),
        finishedAt: new Date(timing.finishedAt).toISOString(),
      };

const commandOutput = ({ part, command, result, timing }: CommandOutputOptions): CommandOutput => ({
  commandId: part.toolCallId,
  command,
  status: result.status,
  ...commandTimes(timing),
  ...exitCodeOf(result.exitCode),
  ...textOutput(result.output),
  detached: true,
});

const backgroundTaskId = (part: HarnessToolPart) =>
  Option.map(
    Schema.decodeUnknownOption(BackgroundTask)(part.output),
    (task) => task.backgroundTaskId,
  );

const backgroundCommandPart = (context: HarnessToolContext, input: CommandInput) =>
  harnessStepPart({
    part: context.part,
    timing: context.timing,
    step: {
      kind: "backgroundCommand",
      command: unwrapShellCommand(input.command),
      description: input.description,
      taskId: Option.getOrUndefined(backgroundTaskId(context.part)),
    },
  });

const runCommandInput = ({ command, description }: CommandInput) => ({
  command: unwrapShellCommand(command),
  ...(description === undefined ? {} : { description }),
});

const pendingCommand = (part: HarnessToolPart, input: RunCommandInput | undefined) => [
  harnessCodingPart({ part, tool: "RunCommand", input }),
];

const finishedCommand = ({ part, input, result, timing }: FinishedCommandOptions) => [
  harnessCodingPart({
    part: { ...Struct.omit(part, "errorText"), state: "output-available" },
    tool: "RunCommand",
    input,
    output: commandOutput({ part, command: input.command, result, timing }),
  }),
];

const runCommandParts = ({ part, input, timing, stopped }: RunCommandPartOptions) => {
  const settled = part.state === "output-available" || part.state === "output-error";

  if (input === undefined) {
    return settled || stopped ? Option.none() : Option.some(pendingCommand(part, undefined));
  }

  const commandInput = runCommandInput(input);
  const finished = (result: HarnessCommandResult) =>
    finishedCommand({ part, input: commandInput, result, timing });

  if (part.state === "input-streaming") {
    return Option.some(stopped ? finished(STOPPED) : pendingCommand(part, commandInput));
  }
  if (!settled) {
    return Option.orElse(
      readCommandParts({ part, command: commandInput.command, result: Option.none() }),
      () => Option.some(stopped ? finished(STOPPED) : pendingCommand(part, commandInput)),
    );
  }

  return Option.flatMap(commandResult(part), (result) =>
    Option.orElse(
      readCommandParts({ part, command: commandInput.command, result: Option.some(result) }),
      () => Option.some(finished(result)),
    ),
  );
};

const isBackground = (part: HarnessToolPart, input: CommandInput) =>
  input.run_in_background === true || Option.isSome(backgroundTaskId(part));

export const commandParts = (context: HarnessToolContext) => {
  const input = Option.getOrUndefined(Schema.decodeUnknownOption(CommandInput)(context.part.input));

  if (input !== undefined && isBackground(context.part, input)) {
    return Option.some<ReadonlyArray<ViewChainPart>>([backgroundCommandPart(context, input)]);
  }

  if (
    input !== undefined &&
    context.part.state === "input-available" &&
    !context.stopped &&
    commandWaits(input.command)
  ) {
    return Option.some<ReadonlyArray<ViewChainPart>>([
      harnessStepPart({
        part: context.part,
        timing: context.timing,
        step: {
          kind: "monitor",
          command: unwrapShellCommand(input.command),
          description: input.description,
        },
      }),
    ]);
  }

  return runCommandParts({ ...context, input });
};
