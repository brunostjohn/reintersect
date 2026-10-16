import type { CommandLine, CommandShape, UsageProblem } from "./types";
import { AutoCorrect, CliConfig } from "@effect/cli";
import { Array, Match, Option, Order, pipe } from "effect";
import { choicesOf, isChoiceList } from "./layout";

interface ValueCheck {
  readonly path: ReadonlyArray<string>;
  readonly flag: string;
  readonly accepted: string;
  readonly value: string;
}

export const HELP_FLAG = "--help";

const HELP_FLAGS = ["-h", HELP_FLAG];

export const BUILT_IN_FLAGS = ["--version", "--wizard"];

export const BUILT_IN_VALUE_FLAGS = ["--completions", "--log-level"];

const INTEGER_VALUE = "integer";

const WHOLE_NUMBER = /^-?\d+$/u;

const SHORT_FLAG_CLUSTER = /^-[A-Za-z]{2,}$/u;

const SUGGESTION_DISTANCE = 2;

export const help = (path: ReadonlyArray<string>): CommandLine => ({ _tag: "Help", path });

export const run = (path: ReadonlyArray<string>): CommandLine => ({ _tag: "Run", path });

export const invalid = (problem: UsageProblem): CommandLine => ({ _tag: "Invalid", problem });

export const isHelpFlag = (token: string) => HELP_FLAGS.includes(token);

export const isFlag = (token: string) => token.length > 1 && token.startsWith("-");

export const closestTo = (input: string, candidates: ReadonlyArray<string>) =>
  pipe(
    candidates,
    Array.map(
      (candidate) =>
        [
          candidate,
          AutoCorrect.levensteinDistance(input, candidate, CliConfig.defaultConfig),
        ] as const,
    ),
    Array.filter(([, distance]) => distance <= SUGGESTION_DISTANCE),
    Array.sort(Order.mapInput(Order.number, ([, distance]: readonly [string, number]) => distance)),
    Array.head,
    Option.map(([candidate]) => candidate),
  );

export const valueProblem = ({
  path,
  flag,
  accepted,
  value,
}: ValueCheck): Option.Option<UsageProblem> =>
  Match.value(accepted).pipe(
    Match.when(isChoiceList, (choices) =>
      Array.contains(choicesOf(choices), value)
        ? Option.none()
        : Option.some<UsageProblem>({
            _tag: "InvalidChoice",
            path,
            flag,
            value,
            choices: choicesOf(choices),
          }),
    ),
    Match.when(INTEGER_VALUE, () =>
      WHOLE_NUMBER.test(value)
        ? Option.none()
        : Option.some<UsageProblem>({ _tag: "NotANumber", path, flag, value }),
    ),
    Match.orElse(() => Option.none()),
  );

export const isBooleanCluster = (shape: CommandShape, token: string) =>
  SHORT_FLAG_CLUSTER.test(token) &&
  Array.every(token.slice(1).split(""), (letter) =>
    Array.some(
      shape.flags,
      ({ names, value }) => Option.isNone(value) && Array.contains(names, `-${letter}`),
    ),
  );
