import type { ProblemNaming, UsageProblem } from "./types";
import { Match, Option } from "effect";
import { orList } from "./layout";

export const usageHint = (naming: ProblemNaming, path: ReadonlyArray<string>) =>
  `Run ${naming.help(path)} to see how to use it.`;

export const describeProblem = (problem: UsageProblem, naming: ProblemNaming) => {
  const command = naming.command(problem.path);
  const help = naming.help(problem.path);

  return Match.value(problem).pipe(
    Match.tagsExhaustive({
      UnknownCommand: ({ name, suggestion, path }) =>
        Option.match(suggestion, {
          onSome: (closest) =>
            `Unknown command "${name}". Did you mean ${naming.command([...path, closest])}?`,
          onNone: () => `Unknown command "${name}". Run ${help} to see the commands.`,
        }),
      UnknownFlag: ({ flag, suggestion }) =>
        Option.match(suggestion, {
          onSome: (closest) => `${command} doesn't have a ${flag} flag. Did you mean ${closest}?`,
          onNone: () => `${command} doesn't have a ${flag} flag. Run ${help} to see its flags.`,
        }),
      MissingValue: ({ flag }) => `${flag} needs a value. Run ${help} to see how to use it.`,
      DetachedValue: ({ flag, value }) =>
        `${flag} takes its value after "=", like ${flag}=${value}.`,
      InvalidChoice: ({ flag, value, choices }) =>
        `${flag} takes ${orList(choices)}, not "${value}".`,
      NotANumber: ({ flag, value }) => `${flag} takes a whole number, not "${value}".`,
      UnexpectedArgument: ({ value }) =>
        `${command} doesn't take "${value}". Run ${help} to see how to use it.`,
      MissingArgument: ({ name }) => `${command} needs a ${name}. Run ${help} for examples.`,
    }),
  );
};
