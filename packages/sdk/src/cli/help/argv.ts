import type { CommandLine, CommandShape } from "./types";
import type { CommandShapes } from "./usage";
import { Array, Match, Option, Record } from "effect";
import { scanArguments } from "./scan";
import {
  BUILT_IN_FLAGS,
  BUILT_IN_VALUE_FLAGS,
  closestTo,
  HELP_FLAG,
  help,
  invalid,
  isFlag,
  isHelpFlag,
  run,
} from "./tokens";
import { pathKey } from "./usage";

interface Descent {
  readonly shapes: CommandShapes;
  readonly shape: CommandShape;
  readonly tokens: ReadonlyArray<string>;
}

const HELP_COMMAND = "help";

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
