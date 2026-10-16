import type { CommandLine, CommandShape, UsageProblem } from "./types";
import type { CommandShapes } from "./usage";
import { AutoCorrect, CliConfig } from "@effect/cli";
import { Array, Match, Option, Order, pipe, Record } from "effect";
import { choicesOf, isChoiceList } from "./layout";
import { pathKey } from "./usage";

interface ScanState {
  readonly shape: CommandShape;
  readonly tokens: ReadonlyArray<string>;
  readonly given: number;
}

interface FlagScan extends ScanState {
  readonly token: string;
}

interface ParsedFlag extends FlagScan {
  readonly inline: Option.Option<string>;
}

interface ValueCheck {
  readonly path: ReadonlyArray<string>;
  readonly flag: string;
  readonly accepted: string;
  readonly value: string;
}

interface Descent {
  readonly shapes: CommandShapes;
  readonly shape: CommandShape;
  readonly tokens: ReadonlyArray<string>;
}

const HELP_FLAG = "--help";

const HELP_FLAGS = ["-h", HELP_FLAG];

const HELP_COMMAND = "help";

const END_OF_FLAGS = "--";

const BUILT_IN_FLAGS = ["--version", "--wizard"];

const BUILT_IN_VALUE_FLAGS = ["--completions", "--log-level"];

const BOOLEAN_VALUES = ["true", "false"];

const INTEGER_VALUE = "integer";

const WHOLE_NUMBER = /^-?\d+$/u;

const SHORT_FLAG_CLUSTER = /^-[A-Za-z]{2,}$/u;

const SUGGESTION_DISTANCE = 2;

const help = (path: ReadonlyArray<string>): CommandLine => ({ _tag: "Help", path });

const run = (path: ReadonlyArray<string>): CommandLine => ({ _tag: "Run", path });

const invalid = (problem: UsageProblem): CommandLine => ({ _tag: "Invalid", problem });

const isHelpFlag = (token: string) => HELP_FLAGS.includes(token);

const isFlag = (token: string) => token.length > 1 && token.startsWith("-");

const closestTo = (input: string, candidates: ReadonlyArray<string>) =>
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

const missingArgument = (shape: CommandShape, given: number) =>
  Option.match(
    Array.findFirst(Array.drop(shape.arguments, given), ({ optional }) => !optional),
    {
      onNone: () => run(shape.path),
      onSome: ({ name }) => invalid({ _tag: "MissingArgument", path: shape.path, name }),
    },
  );

const valueProblem = ({ path, flag, accepted, value }: ValueCheck): Option.Option<UsageProblem> =>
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

const isBooleanCluster = (shape: CommandShape, token: string) =>
  SHORT_FLAG_CLUSTER.test(token) &&
  Array.every(token.slice(1).split(""), (letter) =>
    Array.some(
      shape.flags,
      ({ names, value }) => Option.isNone(value) && Array.contains(names, `-${letter}`),
    ),
  );

const afterEndOfFlags = ({ shape, tokens, given }: ScanState) =>
  Option.match(Array.get(tokens, shape.arguments.length - given), {
    onNone: () => missingArgument(shape, given + tokens.length),
    onSome: (value) => invalid({ _tag: "UnexpectedArgument", path: shape.path, value }),
  });

const booleanFlag = ({ shape, token, tokens, given, inline }: ParsedFlag) =>
  Option.match(inline, {
    onSome: (value) =>
      Array.contains(BOOLEAN_VALUES, value)
        ? scanArguments({ shape, tokens, given })
        : invalid({
            _tag: "InvalidChoice",
            path: shape.path,
            flag: token,
            value,
            choices: BOOLEAN_VALUES,
          }),
    onNone: () =>
      Option.match(
        Option.filter(Array.head(tokens), (next) => Array.contains(BOOLEAN_VALUES, next)),
        {
          onNone: () => scanArguments({ shape, tokens, given }),
          onSome: (value) =>
            invalid({ _tag: "DetachedValue", path: shape.path, flag: token, value }),
        },
      ),
  });

const valuedFlag = ({ shape, token, tokens, given, inline }: ParsedFlag, accepted: string) =>
  Option.match(
    Option.orElse(inline, () =>
      Option.filter(Array.head(tokens), (next) => !next.startsWith(END_OF_FLAGS)),
    ),
    {
      onNone: () => invalid({ _tag: "MissingValue", path: shape.path, flag: token }),
      onSome: (value) =>
        Option.match(valueProblem({ path: shape.path, flag: token, accepted, value }), {
          onSome: invalid,
          onNone: () =>
            scanArguments({
              shape,
              tokens: Option.isSome(inline) ? tokens : Array.drop(tokens, 1),
              given,
            }),
        }),
    },
  );

const scanFlag = (scan: FlagScan): CommandLine => {
  const { shape } = scan;
  const [name = scan.token, ...inlineParts] = scan.token.split("=");
  const inline = Array.isNonEmptyReadonlyArray(inlineParts)
    ? Option.some(Array.join(inlineParts, "="))
    : Option.none();
  const parsed: ParsedFlag = { ...scan, token: name, inline };

  return Option.match(
    Array.findFirst(shape.flags, ({ names }) => Array.contains(names, name)),
    {
      onNone: () =>
        isBooleanCluster(shape, name)
          ? scanArguments(scan)
          : invalid({
              _tag: "UnknownFlag",
              path: shape.path,
              flag: name,
              suggestion: closestTo(
                name,
                Array.map(shape.flags, ({ long }) => `--${long}`),
              ),
            }),
      onSome: (flag) =>
        Option.match(flag.value, {
          onNone: () => booleanFlag(parsed),
          onSome: (accepted) => valuedFlag(parsed, accepted),
        }),
    },
  );
};

const scanArguments = ({ shape, tokens, given }: ScanState): CommandLine =>
  Option.match(Array.head(tokens), {
    onNone: () => missingArgument(shape, given),
    onSome: (token) => {
      const rest = Array.drop(tokens, 1);

      return Match.value(token).pipe(
        Match.when(END_OF_FLAGS, () => afterEndOfFlags({ shape, tokens: rest, given })),
        Match.when(isHelpFlag, () => help(shape.path)),
        Match.when(
          (candidate) => Array.contains(BUILT_IN_VALUE_FLAGS, candidate),
          () => scanArguments({ shape, tokens: Array.drop(rest, 1), given }),
        ),
        Match.when(
          (candidate) => Array.contains(BUILT_IN_FLAGS, candidate),
          () => scanArguments({ shape, tokens: rest, given }),
        ),
        Match.when(isFlag, (flag) => scanFlag({ shape, token: flag, tokens: rest, given })),
        Match.when(
          () => given < shape.arguments.length,
          () => scanArguments({ shape, tokens: rest, given: given + 1 }),
        ),
        Match.orElse((value) => invalid({ _tag: "UnexpectedArgument", path: shape.path, value })),
      );
    },
  });

const descend = ({ shapes, shape, tokens }: Descent): CommandLine => {
  if (Array.isEmptyReadonlyArray(shape.children)) return scanArguments({ shape, tokens, given: 0 });

  return Option.match(Array.head(tokens), {
    onNone: () => help(shape.path),
    onSome: (token) => {
      const rest = Array.drop(tokens, 1);

      return Match.value(token).pipe(
        Match.when(isHelpFlag, () => help(shape.path)),
        Match.when(
          (candidate) => candidate === HELP_COMMAND && Array.isEmptyReadonlyArray(shape.path),
          () => descend({ shapes, shape, tokens: [...rest, HELP_FLAG] }),
        ),
        Match.when(
          (candidate) =>
            Array.contains(BUILT_IN_FLAGS, candidate) ||
            Array.contains(BUILT_IN_VALUE_FLAGS, candidate),
          () => run(shape.path),
        ),
        Match.when(isFlag, (flag) =>
          invalid({ _tag: "UnknownFlag", path: shape.path, flag, suggestion: Option.none() }),
        ),
        Match.orElse((name) =>
          Option.match(Record.get(shapes, pathKey([...shape.path, name])), {
            onSome: (child) => descend({ shapes, shape: child, tokens: rest }),
            onNone: () =>
              invalid({
                _tag: "UnknownCommand",
                path: shape.path,
                name,
                suggestion: closestTo(name, shape.children),
              }),
          }),
        ),
      );
    },
  });
};

export const parseCommandLine = (shapes: CommandShapes, args: ReadonlyArray<string>) =>
  Option.match(Record.get(shapes, pathKey([])), {
    onNone: () => run([]),
    onSome: (root) => descend({ shapes, shape: root, tokens: args }),
  });
