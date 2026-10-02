import type { ParsedShellArgs, ShellRead } from "#agentTranscript/types";
import { Array, Match, Option, pipe } from "effect";
import { flagValues, hasFlag, parseArgs } from "#agentTranscript/shellArgs";
import {
  FIND_ACTIONS,
  FIND_NAME_TESTS,
  FOLLOW_FLAGS,
  GREP_VALUE_FLAGS,
  HEAD_VALUE_FLAGS,
  LS_VALUE_FLAGS,
  NL_VALUE_FLAGS,
  NO_VALUE_FLAGS,
  OUTPUT_FLAGS,
  PATTERN_FILE_FLAGS,
  PATTERN_FLAGS,
  RG_COMMAND_FLAGS,
  RG_VALUE_FLAGS,
  SED_QUIET_FLAGS,
  SED_VALUE_FLAGS,
  SED_WRITE_FLAGS,
} from "#agentTranscript/shellReadFlags";
import { shellPipeline } from "#agentTranscript/shellWords";

type Stage = ReadonlyArray<string>;

type Classified = Option.Option<Array.NonEmptyReadonlyArray<ShellRead>>;

const COMMAND_NAME = /^(?:[\w.-]*\/)*([a-z]+)$/u;

const NUMERIC_COUNT = /^-(\d+)$/u;

const PRINT_SCRIPT = /^\s*(?:\d+|\$)(?:\s*,\s*(?:\d+|\$))?\s*p\s*$/u;

const STDIN = "-";

const reads = (paths: ReadonlyArray<string>): Classified =>
  pipe(
    Option.liftPredicate(paths, Array.isNonEmptyReadonlyArray),
    Option.filter((files) => !files.includes(STDIN)),
    Option.map((files) => Array.map(files, (path): ShellRead => ({ kind: "read", path }))),
  );

const noFiles = ({ positionals }: ParsedShellArgs) => positionals.length === 0;

const counted = (args: Stage) =>
  Array.flatMap(args, (arg) => {
    const count = NUMERIC_COUNT.exec(arg)?.[1];

    return count === undefined ? [arg] : ["-n", count];
  });

const readFiles = (args: Stage, valueFlags: ReadonlySet<string>) =>
  pipe(
    parseArgs(args, valueFlags),
    Option.flatMap(({ positionals }) => reads(positionals)),
  );

const tailFiles = (args: Stage) =>
  pipe(
    parseArgs(counted(args), HEAD_VALUE_FLAGS),
    Option.filter((parsed) => !hasFlag(parsed, FOLLOW_FLAGS)),
    Option.flatMap(({ positionals }) => reads(positionals)),
  );

const sedScripts = (parsed: ParsedShellArgs) => {
  const expressions = flagValues(parsed, ["-e", "--expression"]);

  return expressions.length > 0
    ? { scripts: expressions, files: parsed.positionals }
    : { scripts: parsed.positionals.slice(0, 1), files: parsed.positionals.slice(1) };
};

const isPrintOnly = (scripts: ReadonlyArray<string>) =>
  scripts.length > 0 &&
  scripts.every((script) =>
    script
      .split(";")
      .filter((command) => command.trim() !== "")
      .every((command) => PRINT_SCRIPT.test(command)),
  );

const sedPrint = (args: Stage) =>
  pipe(
    parseArgs(args, SED_VALUE_FLAGS),
    Option.filter(
      (parsed) => hasFlag(parsed, SED_QUIET_FLAGS) && !hasFlag(parsed, SED_WRITE_FLAGS),
    ),
    Option.map(sedScripts),
    Option.filter(({ scripts }) => isPrintOnly(scripts)),
  );

const searchOf = (parsed: ParsedShellArgs) => {
  const [patternFlag] = flagValues(parsed, PATTERN_FLAGS);
  const fromFile = hasFlag(parsed, PATTERN_FILE_FLAGS);
  const [query, ...paths] =
    patternFlag === undefined && !fromFile
      ? parsed.positionals
      : [patternFlag, ...parsed.positionals];

  return { query, paths };
};

const searchReads = (parsed: ParsedShellArgs): Classified => {
  const { query, paths } = searchOf(parsed);

  if (query === undefined && !hasFlag(parsed, PATTERN_FILE_FLAGS)) return Option.none();

  return Option.some([{ kind: "search", query, path: paths[0] }]);
};

const ripgrep = (args: Stage) =>
  pipe(
    parseArgs(args, RG_VALUE_FLAGS),
    Option.filter((parsed) => !hasFlag(parsed, RG_COMMAND_FLAGS)),
    Option.flatMap((parsed) =>
      hasFlag(parsed, ["--files"])
        ? Option.some<Array.NonEmptyReadonlyArray<ShellRead>>([
            { kind: "list", path: parsed.positionals[0] },
          ])
        : searchReads(parsed),
    ),
  );

const grep = (args: Stage) => Option.flatMap(parseArgs(args, GREP_VALUE_FLAGS), searchReads);

const listing = (args: Stage) =>
  Option.map(parseArgs(args, LS_VALUE_FLAGS), ({ positionals }) =>
    Option.match(Array.match(positionals, { onEmpty: Option.none, onNonEmpty: Option.some }), {
      onNone: (): Array.NonEmptyReadonlyArray<ShellRead> => [{ kind: "list" }],
      onSome: (paths) => Array.map(paths, (path): ShellRead => ({ kind: "list", path })),
    }),
  );

const find = (args: Stage): Classified => {
  const expressionAt = args.findIndex((arg) => arg.startsWith("-") || arg === "(" || arg === "!");
  const paths = expressionAt < 0 ? args : args.slice(0, expressionAt);
  const expression = expressionAt < 0 ? [] : args.slice(expressionAt);

  if (expression.some((arg) => FIND_ACTIONS.has(arg))) return Option.none();

  const nameAt = expression.findIndex((arg) => FIND_NAME_TESTS.has(arg));
  const name = nameAt < 0 ? undefined : expression[nameAt + 1];

  return Option.some([
    name === undefined
      ? { kind: "list", path: paths[0] }
      : { kind: "search", query: name, path: paths[0] },
  ]);
};

const commandOf = ([name = "", ...args]: Stage) =>
  Option.map(Option.fromNullable(COMMAND_NAME.exec(name)?.[1]), (command) => ({ command, args }));

const firstStage = (stage: Stage) =>
  Option.flatMap(commandOf(stage), ({ command, args }) =>
    Match.value(command).pipe(
      Match.when("cat", () => readFiles(args, NO_VALUE_FLAGS)),
      Match.when("nl", () => readFiles(args, NL_VALUE_FLAGS)),
      Match.when("head", () => tailFiles(args)),
      Match.when("tail", () => tailFiles(args)),
      Match.when("sed", () => Option.flatMap(sedPrint(args), ({ files }) => reads(files))),
      Match.when("rg", () => ripgrep(args)),
      Match.when("grep", () => grep(args)),
      Match.when("ls", () => listing(args)),
      Match.when("find", () => find(args)),
      Match.orElse((): Classified => Option.none()),
    ),
  );

const filterQuery = (stage: Stage) =>
  Option.flatMap(commandOf(stage), ({ command, args }) => {
    if (command !== "rg" && command !== "grep") return Option.none();

    return pipe(
      parseArgs(args, command === "rg" ? RG_VALUE_FLAGS : GREP_VALUE_FLAGS),
      Option.map(searchOf),
      Option.filter(({ query, paths }) => query !== undefined && paths.length === 0),
      Option.map(({ query }) => query),
    );
  });

const isPassiveFilter = (stage: Stage) =>
  Option.exists(commandOf(stage), ({ command, args }) =>
    Match.value(command).pipe(
      Match.when("head", () => Option.exists(parseArgs(counted(args), HEAD_VALUE_FLAGS), noFiles)),
      Match.when("tail", () =>
        Option.exists(
          parseArgs(counted(args), HEAD_VALUE_FLAGS),
          (parsed) => noFiles(parsed) && !hasFlag(parsed, FOLLOW_FLAGS),
        ),
      ),
      Match.when("sed", () => Option.exists(sedPrint(args), ({ files }) => files.length === 0)),
      Match.when("nl", () => Option.exists(parseArgs(args, NL_VALUE_FLAGS), noFiles)),
      Match.when(Match.is("sort", "uniq", "wc"), () =>
        Option.exists(
          parseArgs(args, NO_VALUE_FLAGS),
          (parsed) => noFiles(parsed) && !hasFlag(parsed, OUTPUT_FLAGS),
        ),
      ),
      Match.orElse(() => false),
    ),
  );

const filtered = (
  first: Array.NonEmptyReadonlyArray<ShellRead>,
  query: string | undefined,
): Array.NonEmptyReadonlyArray<ShellRead> => {
  const [lead] = first;

  if (query === undefined || lead.kind === "search") return first;

  return [{ kind: "search", query, path: lead.path }];
};

const withFilters = (
  first: Array.NonEmptyReadonlyArray<ShellRead>,
  filters: ReadonlyArray<Stage>,
) =>
  Array.reduce(filters, Option.some(first), (classified, stage) =>
    Option.flatMap(classified, (built) =>
      Option.match(filterQuery(stage), {
        onSome: (query) => Option.some(filtered(built, query)),
        onNone: () => (isPassiveFilter(stage) ? Option.some(built) : Option.none()),
      }),
    ),
  );

export const parseShellReads = (command: string): Classified =>
  Option.flatMap(shellPipeline(command), ([first = [], ...filters]) =>
    Option.flatMap(firstStage(first), (classified) => withFilters(classified, filters)),
  );
