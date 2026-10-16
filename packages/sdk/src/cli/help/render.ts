import type {
  BuiltInFlag,
  CommandGroup,
  CommandHelp,
  CommandShape,
  HelpRow,
  HelpStyle,
  ProblemNaming,
} from "./types";
import type { CommandShapes } from "./usage";
import { Array, Option, pipe, Record } from "effect";
import { CLI_NAME, docsPage } from "#cli/constants";
import { flagRows, INDENT, section, table, usageArguments, widthOf } from "./layout";
import { COMMAND_HELP } from "./spec";
import { pathKey } from "./usage";

interface PageOptions {
  readonly shape: CommandShape;
  readonly help: CommandHelp;
  readonly style: HelpStyle;
}

export interface RenderHelpOptions {
  readonly shapes: CommandShapes;
  readonly path: ReadonlyArray<string>;
  readonly style: HelpStyle;
}

const ROOT_BUILT_INS: ReadonlyArray<BuiltInFlag> = [
  { names: ["-h", "--help"], description: "Show help for a command." },
  { names: ["--version"], description: "Show the CLI version." },
];

const commandName = (path: ReadonlyArray<string>) => Array.join([CLI_NAME, ...path], " ");

export const REINTERSECT_NAMING: ProblemNaming = {
  command: commandName,
  help: (path) => `${commandName(path)} --help`,
};

const helpOf = (path: ReadonlyArray<string>) => Record.get(COMMAND_HELP, pathKey(path));

const groupsOf = ({ shape, help }: Pick<PageOptions, "shape" | "help">) => {
  const listed = help.groups ?? [];
  const unlisted = Array.filter(
    shape.children,
    (child) => !Array.some(listed, ({ commands }) => Array.contains(commands, child)),
  );
  const groups: ReadonlyArray<CommandGroup> = Array.isEmptyReadonlyArray(unlisted)
    ? listed
    : [...listed, { title: "More commands", commands: unlisted }];

  return Array.map(groups, (group) => ({
    ...group,
    commands: Array.filter(group.commands, (command) => Array.contains(shape.children, command)),
  }));
};

const commandRows = (shape: CommandShape, commands: ReadonlyArray<string>) =>
  Array.map(
    commands,
    (command): HelpRow => [
      command,
      Option.match(helpOf([...shape.path, command]), {
        onNone: () => "",
        onSome: ({ summary }) => summary,
      }),
    ],
  );

const usageLine = (shape: CommandShape) =>
  Array.join(
    [
      commandName(shape.path),
      ...(Array.isEmptyReadonlyArray(shape.children) ? [] : ["<command>"]),
      ...usageArguments(shape),
      ...(Array.isEmptyReadonlyArray(shape.flags) && !Array.isEmptyReadonlyArray(shape.path)
        ? []
        : ["[flags]"]),
    ],
    " ",
  );

const renderPage = ({ shape, help, style }: PageOptions) => {
  const groups = groupsOf({ shape, help });
  const groupWidth = widthOf(Array.flatMap(groups, ({ commands }) => commandRows(shape, commands)));
  const argumentRows = Array.filterMap(shape.arguments, ({ name }) =>
    Option.map(
      Option.fromNullable(help.arguments?.[name]),
      (description): HelpRow => [name, description],
    ),
  );
  const flags = flagRows({
    shape,
    flags: help.flags ?? {},
    builtIns: Array.isEmptyReadonlyArray(shape.path) ? ROOT_BUILT_INS : [],
  });
  const groupHint = Array.isEmptyReadonlyArray(shape.children)
    ? []
    : [
        `${INDENT}Run ${style.accent(`${commandName(shape.path)} <command> --help`)} for a command's flags and examples.`,
      ];

  return Array.join(
    [
      help.summary,
      "",
      ...(help.details === undefined ? [] : [...help.details, ""]),
      ...section({ title: "Usage", lines: [`${INDENT}${usageLine(shape)}`], style }),
      ...section({ title: "Arguments", lines: table({ rows: argumentRows, style }), style }),
      ...Array.flatMap(groups, ({ title, commands }) =>
        section({
          title,
          lines: table({ rows: commandRows(shape, commands), style, width: groupWidth }),
          style,
        }),
      ),
      ...section({ title: "Flags", lines: table({ rows: flags, style }), style }),
      ...section({
        title: "Examples",
        lines: Array.map(help.examples, (example) => `${INDENT}${style.dim("$")} ${example}`),
        style,
      }),
      ...section({
        title: "Learn more",
        lines: [
          ...groupHint,
          `${INDENT}Read the docs at ${style.accent(docsPage("reference/cli"))}`,
        ],
        style,
      }),
    ],
    "\n",
  ).trimEnd();
};

export const renderHelp = ({ shapes, path, style }: RenderHelpOptions) =>
  pipe(
    Option.all({ shape: Record.get(shapes, pathKey(path)), help: helpOf(path) }),
    Option.map(({ shape, help }) => renderPage({ shape, help, style })),
    Option.getOrElse(() => `Run ${commandName([])} --help to see the commands.`),
  );
