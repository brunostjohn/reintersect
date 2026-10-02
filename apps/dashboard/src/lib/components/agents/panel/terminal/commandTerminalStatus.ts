import type { CommandTerminalCommand } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export interface CommandTerminalStatusOptions {
  readonly command: CommandTerminalCommand;
  readonly canWrite: boolean;
  readonly outputFailed: boolean;
}

const RETRY_OUTPUT = { label: m.common_actions_try_again(), kind: "reconnect" } as const;

const finishedMessage = ({ state, exitCode }: CommandTerminalCommand) =>
  Match.value(state).pipe(
    Match.when("Completed", () =>
      exitCode === null
        ? m.agents_command_terminal_finished()
        : m.agents_command_terminal_finished_with_code({ exitCode }),
    ),
    Match.when("Failed", () =>
      exitCode === null
        ? m.agents_command_terminal_failed()
        : m.agents_command_terminal_failed_with_code({ exitCode }),
    ),
    Match.when("Cancelled", () => m.agents_command_terminal_stopped()),
    Match.when("TimedOut", () => m.agents_command_terminal_timed_out()),
    Match.when("OutputLimitExceeded", () => m.agents_command_terminal_output_limit()),
    Match.when("Lost", () => m.agents_command_terminal_lost()),
    Match.whenOr("Queued", "Running", () => undefined),
    Match.exhaustive,
  );

export const commandTerminalStatus = ({
  command,
  canWrite,
  outputFailed,
}: CommandTerminalStatusOptions) => {
  const finished = finishedMessage(command);

  if (outputFailed) {
    return { message: m.agents_command_terminal_output_failed(), action: RETRY_OUTPUT };
  }
  if (finished !== undefined) return { message: finished };
  if (!canWrite) return { message: m.agents_command_terminal_view_only() };

  return undefined;
};
