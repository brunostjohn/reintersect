import type { CommandLine, CommandShape } from "./types";
import { Array, Match, Option } from "effect";
import {
  BUILT_IN_FLAGS,
  BUILT_IN_VALUE_FLAGS,
  closestTo,
  help,
  invalid,
  isBooleanCluster,
  isFlag,
  isHelpFlag,
  run,
  valueProblem,
} from "./tokens";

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

const END_OF_FLAGS = "--";

const BOOLEAN_VALUES = ["true", "false"];

const missingArgument = (shape: CommandShape, given: number) =>
  Option.match(
    Array.findFirst(Array.drop(shape.arguments, given), ({ optional }) => !optional),
    {
      onNone: () => run(shape.path),
      onSome: ({ name }) => invalid({ _tag: "MissingArgument", path: shape.path, name }),
    },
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

export const scanArguments = ({ shape, tokens, given }: ScanState): CommandLine =>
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
