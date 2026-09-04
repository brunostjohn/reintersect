import type { Tool } from "@effect/ai";
import type {
  CheckCommand,
  ReadCommandOutput,
  RunCode,
  RunCommand,
  SendCommandInput,
  StartCommand,
  StopCommand,
  WaitCommand,
} from "./tools";
import { Buffer } from "node:buffer";
import { createId } from "@paralleldrive/cuid2";
import { Effect } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { shellQuote } from "#services/codingWorkspaceHelpers";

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

export const WaitCommandLive = Effect.fn("ai.WaitCommandLive")(function* ({
  commandId,
  waitMilliseconds = 5000,
}: Tool.Parameters<typeof WaitCommand>) {
  const workspace = yield* CodingWorkspace;
  const initial = yield* workspace.commandResult(commandId);
  if (initial.status !== "running" && initial.status !== "queued") return initial;
  yield* Effect.sleep(`${waitMilliseconds} millis`);

  return yield* workspace.commandResult(commandId);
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
      repositoryId: input.repositoryId,
    },
    false,
  );
});
