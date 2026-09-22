import type { Tool } from "@effect/ai";
import type { CommandResult } from "./schemas";
import type {
  CheckCommand,
  ReadCommandOutput,
  RunCode,
  RunCommand,
  SendCommandInput,
  StartCommand,
  StopCommand,
} from "./tools";
import { Buffer } from "node:buffer";
import { createId } from "@paralleldrive/cuid2";
import { Effect, Ref, Schedule, Stream } from "effect";
import {
  disableAgentTaskContinuationForCommand,
  promoteAgentTaskContinuationForCommand,
} from "#exports/services/agentTaskContinuations";
import { CodingWorkspace } from "#services/codingWorkspace";
import { shellQuote } from "#services/codingWorkspaceHelpers";
import { RUN_COMMAND_DEFAULT_WAIT_MILLISECONDS } from "./common";

const CODE_EXECUTION = {
  javascript: { extension: "js", runtime: "bun" },
  python: { extension: "py", runtime: "python3" },
  typescript: { extension: "ts", runtime: "bun" },
} as const;

type StartCodingCommandInput = Tool.Parameters<typeof StartCommand> & {
  readonly displayCommand?: string;
};

const startCommand = Effect.fn("ai.startCodingCommand")(function* (
  input: StartCodingCommandInput,
  background: boolean,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.startCommand({ ...input, background });
});

export const RunCommandLive = Effect.fn("ai.RunCommandLive")(function* (
  input: Tool.Parameters<typeof RunCommand>,
) {
  return yield* startCommand(input, false);
});

export const StartCommandLive = Effect.fn("ai.StartCommandLive")(function* (
  input: Tool.Parameters<typeof StartCommand>,
) {
  return yield* startCommand(input, true);
});

export const CheckCommandLive = Effect.fn("ai.CheckCommandLive")(function* ({
  commandId,
}: Tool.Parameters<typeof CheckCommand>) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.commandResult(commandId);
});

export const ReadCommandOutputLive = Effect.fn("ai.ReadCommandOutputLive")(function* ({
  commandId,
  cursor,
  query,
}: Tool.Parameters<typeof ReadCommandOutput>) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.readCommandOutput(commandId, { cursor, query });
});

export const RUN_COMMAND_POLL_SCHEDULE = Schedule.spaced("1 second").pipe(
  Schedule.intersect(Schedule.recurs(30)),
  Schedule.andThen(Schedule.spaced("5 seconds")),
);

export const RUN_COMMAND_HANDOFF_WARNING =
  "The wait elapsed while the command was still running. It keeps running in the background and this conversation is continued with a system message when it finishes. Block on it with AwaitTasks and its taskId, or read its output with CheckCommand or ReadCommandOutput and the commandId; do not run it again.";

const RUN_COMMAND_READ_RETRY = Schedule.exponential("250 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(2)),
);

interface HandOffRunningCommandOptions {
  readonly workspace: CodingWorkspace;
  readonly commandId: string;
  readonly latest: Ref.Ref<CommandResult["status"]>;
}

const handOffRunningCommand = Effect.fn("ai.handOffRunningCommand")(function* ({
  workspace,
  commandId,
  latest,
}: HandOffRunningCommandOptions) {
  const observed = yield* Ref.get(latest);
  if (observed !== "running") return Stream.empty;

  yield* promoteAgentTaskContinuationForCommand(commandId);
  const settled = yield* workspace
    .commandResult(commandId)
    .pipe(Effect.retry(RUN_COMMAND_READ_RETRY));

  if (settled.status === "running") {
    return Stream.succeed({ ...settled, warnings: [RUN_COMMAND_HANDOFF_WARNING] });
  }

  yield* disableAgentTaskContinuationForCommand(commandId);

  return Stream.succeed(settled);
});

const sameCommandProgress = (previous: CommandResult, next: CommandResult) =>
  previous.status === next.status &&
  previous.totalBytes === next.totalBytes &&
  previous.warnings === next.warnings;

export const runCommandStream = Effect.fn("ai.runCommandStream")(function* (
  input: Tool.Parameters<typeof RunCommand>,
) {
  const workspace = yield* CodingWorkspace;

  const started = yield* startCommand(input, false);
  const latest = yield* Ref.make<CommandResult["status"]>(started.status);
  const waitMilliseconds = input.waitMilliseconds ?? RUN_COMMAND_DEFAULT_WAIT_MILLISECONDS;
  const polled = Stream.repeatEffectWithSchedule(
    workspace.commandResult(started.commandId).pipe(Effect.retry(RUN_COMMAND_READ_RETRY)),
    RUN_COMMAND_POLL_SCHEDULE.pipe(Schedule.upTo(`${waitMilliseconds} millis`)),
  ).pipe(
    Stream.tap(({ status }) => Ref.set(latest, status)),
    Stream.takeUntil(({ status }) => status !== "running"),
  );

  return Stream.succeed(started).pipe(
    Stream.concat(polled),
    Stream.concat(
      Stream.unwrap(handOffRunningCommand({ workspace, commandId: started.commandId, latest })),
    ),
    Stream.changesWith(sameCommandProgress),
  );
});

export const SendCommandInputLive = Effect.fn("ai.SendCommandInputLive")(function* ({
  commandId,
  input,
}: Tool.Parameters<typeof SendCommandInput>) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.sendCommandInput(commandId, input);
});

export const StopCommandLive = Effect.fn("ai.StopCommandLive")(function* ({
  commandId,
}: Tool.Parameters<typeof StopCommand>) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.stopCommand(commandId);
});

export const RunCodeLive = Effect.fn("ai.RunCodeLive")(function* (
  input: Tool.Parameters<typeof RunCode>,
) {
  const encoded = Buffer.from(input.code).toString("base64");
  const execution = CODE_EXECUTION[input.language];
  const temporaryPath = `/tmp/reintersect-code-${createId()}.${execution.extension}`;
  const command = `trap ${shellQuote(`rm -f ${shellQuote(temporaryPath)}`)} EXIT; printf %s ${shellQuote(encoded)} | base64 --decode > ${shellQuote(temporaryPath)}; ${execution.runtime} ${shellQuote(temporaryPath)}`;

  return yield* startCommand(
    {
      command,
      displayCommand: `Run ${input.language} code`,
      cwd: input.cwd,
      interactive: false,
    },
    false,
  );
});
