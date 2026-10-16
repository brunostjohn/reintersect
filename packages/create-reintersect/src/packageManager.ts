import type { CommandLine, PackageManager, PackageManagerChoice } from "./types";
import { Array, Match, Option, pipe, Schema } from "effect";

export const PACKAGE_MANAGERS = [
  "npm",
  "pnpm",
  "bun",
] as const satisfies ReadonlyArray<PackageManager>;

export const DEFAULT_PNPM_VERSION = "11.15.1";

const USER_AGENT = /^([a-z]+)\/(\S+)/u;

const isPackageManager = Schema.is(Schema.Literal(...PACKAGE_MANAGERS));

const NPM: PackageManagerChoice = { name: "npm", version: Option.none() };

export const detectPackageManager = (userAgent: Option.Option<string>) =>
  pipe(
    userAgent,
    Option.flatMap((agent) => Option.fromNullable(USER_AGENT.exec(agent))),
    Option.flatMap(([, name, version]) =>
      isPackageManager(name)
        ? Option.some<PackageManagerChoice>({ name, version: Option.fromNullable(version) })
        : Option.none(),
    ),
    Option.getOrElse(() => NPM),
  );

export const choosePackageManager = (
  detected: PackageManagerChoice,
  name: PackageManager,
): PackageManagerChoice => (detected.name === name ? detected : { name, version: Option.none() });

export const pnpmVersionOf = (choice: PackageManagerChoice) =>
  Option.getOrElse(choice.version, () => DEFAULT_PNPM_VERSION);

export const installCommand = (name: PackageManager): CommandLine => ({
  command: name,
  args: ["install"],
});

export const runScriptCommand = (name: PackageManager, script: string): CommandLine => ({
  command: name,
  args: ["run", script],
});

const CLI_BINARY = "reintersect";

export const reintersectCommand = (
  name: PackageManager,
  args: ReadonlyArray<string>,
): CommandLine =>
  Match.value(name).pipe(
    Match.when("npm", () => ({ command: "npx", args: [CLI_BINARY, ...args] })),
    Match.when("pnpm", () => ({ command: "pnpm", args: ["exec", CLI_BINARY, ...args] })),
    Match.when("bun", () => ({ command: "bunx", args: [CLI_BINARY, ...args] })),
    Match.exhaustive,
  );

export const commandText = ({ command, args }: CommandLine) => Array.join([command, ...args], " ");
