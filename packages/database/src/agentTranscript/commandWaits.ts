import { Array, Option, pipe } from "effect";
import { parseArgs } from "#agentTranscript/shellArgs";
import { unwrapShellCommand } from "#agentTranscript/shellCommand";
import { shellCommandGroups } from "#agentTranscript/shellWords";

const GH_VALUE_FLAGS = new Set(["--repo", "-R", "--hostname", "--interval", "-i"]);

const SHELL_PREFIX = /^(?:do|then|!|[A-Za-z_][A-Za-z_0-9]*=.*)$/u;

const SLEEP_DURATION = /^\d+(?:\.\d+)?[smhd]?$/u;

const waits = (words: ReadonlyArray<string>) => {
  const [executable, ...args] = Array.dropWhile(words, (word) => SHELL_PREFIX.test(word));
  const name = executable?.split("/").at(-1);

  if (name === "sleep") return args.length > 0 && args.every((arg) => SLEEP_DURATION.test(arg));
  if (name !== "gh") return false;

  return Option.exists(parseArgs(args, GH_VALUE_FLAGS), ({ positionals, flags }) => {
    const [resource, action] = positionals;

    if (resource === "run" && action === "watch") return true;

    return (
      resource === "pr" &&
      action === "checks" &&
      flags.some(([flag, value]) => flag === "--watch" && (value === undefined || value === "true"))
    );
  });
};

export const commandWaits = (command: string) =>
  pipe(
    shellCommandGroups(unwrapShellCommand(command)),
    Option.exists((groups) => Array.some(groups, waits)),
  );
