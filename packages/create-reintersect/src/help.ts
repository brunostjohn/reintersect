import type {
  BuiltInFlag,
  CommandShape,
  FlagHelp,
  HelpRow,
  HelpStyle,
  ProblemNaming,
} from "@reintersect/sdk/internal/cli-kit";
import type { Launcher, PackageManager } from "./types";
import {
  flagRows,
  INDENT,
  section,
  table,
  usageArguments,
} from "@reintersect/sdk/internal/cli-kit";
import { Array } from "effect";
import { TEMPLATE_CHOICES } from "./choices";
import { docsPage } from "./docs";

export interface RenderHelpOptions {
  readonly shape: CommandShape;
  readonly launcher: Launcher;
  readonly style: HelpStyle;
}

const LAUNCHERS = {
  npm: { command: "npm create reintersect@latest", flagSeparator: "-- " },
  pnpm: { command: "pnpm create reintersect", flagSeparator: "" },
  bun: { command: "bun create reintersect", flagSeparator: "" },
} as const satisfies Record<PackageManager, Launcher>;

const FLAG_HELP: Readonly<Record<string, FlagHelp>> = {
  template: { value: "<name>", description: "How your app runs. Defaults to hosted." },
  schema: { description: "Schema library for every template except effect. Defaults to zod." },
  pm: { description: "Package manager. Defaults to the one running this command." },
  yes: { description: "Use the defaults for everything you don't pass, without asking." },
  "no-install": { description: "Skip installing dependencies." },
  "no-git": { description: "Skip creating a git repository." },
  login: { description: "Run reintersect login once your app is ready." },
  dev: { description: "Start reintersect dev once your app is ready." },
};

const BUILT_INS: ReadonlyArray<BuiltInFlag> = [
  { names: ["-h", "--help"], description: "Show this help." },
  { names: ["--version"], description: "Show the version." },
];

export const launcherFor = (packageManager: PackageManager) => LAUNCHERS[packageManager];

export const namingFor = ({ command, flagSeparator }: Launcher): ProblemNaming => ({
  command: () => "create-reintersect",
  help: () => `${command} ${flagSeparator}--help`,
});

export const renderHelp = ({ shape, launcher, style }: RenderHelpOptions) =>
  Array.join(
    [
      "Create a Reintersect app.",
      "",
      ...section({
        title: "Usage",
        lines: [
          `${INDENT}${launcher.command} ${Array.join(usageArguments(shape), " ")} ${launcher.flagSeparator}[flags]`,
        ],
        style,
      }),
      ...section({
        title: "Arguments",
        lines: table({
          rows: Array.map(
            shape.arguments,
            ({ name }): HelpRow => [name, "Folder to create. Its name becomes your app's name."],
          ),
          style,
        }),
        style,
      }),
      ...section({
        title: "Flags",
        lines: table({ rows: flagRows({ shape, flags: FLAG_HELP, builtIns: BUILT_INS }), style }),
        style,
      }),
      ...section({
        title: "Templates",
        lines: table({
          rows: Array.map(
            TEMPLATE_CHOICES,
            ({ value, hint }): HelpRow => [value, `${hint ?? ""}.`],
          ),
          style,
        }),
        style,
      }),
      ...section({
        title: "Examples",
        lines: Array.map(
          [
            launcher.command,
            `${launcher.command} my-app ${launcher.flagSeparator}--template next`,
            `${launcher.command} my-app ${launcher.flagSeparator}--yes --no-git`,
          ],
          (example) => `${INDENT}${style.dim("$")} ${example}`,
        ),
        style,
      }),
      ...section({
        title: "Learn more",
        lines: [`${INDENT}Read the quickstart at ${style.accent(docsPage("quickstart"))}`],
        style,
      }),
    ],
    "\n",
  ).trimEnd();
