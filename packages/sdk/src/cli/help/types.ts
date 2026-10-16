import type { Option } from "effect";

export interface FlagHelp {
  readonly description: string;
  readonly value?: string;
}

export interface BuiltInFlag {
  readonly names: ReadonlyArray<string>;
  readonly description: string;
}

export interface CommandGroup {
  readonly title: string;
  readonly commands: ReadonlyArray<string>;
}

export interface CommandHelp {
  readonly summary: string;
  readonly details?: ReadonlyArray<string>;
  readonly groups?: ReadonlyArray<CommandGroup>;
  readonly arguments?: Readonly<Record<string, string>>;
  readonly flags?: Readonly<Record<string, FlagHelp>>;
  readonly examples: ReadonlyArray<string>;
}

export interface FlagShape {
  readonly long: string;
  readonly names: ReadonlyArray<string>;
  readonly value: Option.Option<string>;
}

export interface ArgumentShape {
  readonly name: string;
  readonly optional: boolean;
}

export interface CommandShape {
  readonly path: ReadonlyArray<string>;
  readonly flags: ReadonlyArray<FlagShape>;
  readonly arguments: ReadonlyArray<ArgumentShape>;
  readonly children: ReadonlyArray<string>;
}

interface ProblemAt<Tag extends string> {
  readonly _tag: Tag;
  readonly path: ReadonlyArray<string>;
}

export interface UnknownCommand extends ProblemAt<"UnknownCommand"> {
  readonly name: string;
  readonly suggestion: Option.Option<string>;
}

export interface UnknownFlag extends ProblemAt<"UnknownFlag"> {
  readonly flag: string;
  readonly suggestion: Option.Option<string>;
}

export interface MissingValue extends ProblemAt<"MissingValue"> {
  readonly flag: string;
}

export interface DetachedValue extends ProblemAt<"DetachedValue"> {
  readonly flag: string;
  readonly value: string;
}

export interface InvalidChoice extends ProblemAt<"InvalidChoice"> {
  readonly flag: string;
  readonly value: string;
  readonly choices: ReadonlyArray<string>;
}

export interface NotANumber extends ProblemAt<"NotANumber"> {
  readonly flag: string;
  readonly value: string;
}

export interface UnexpectedArgument extends ProblemAt<"UnexpectedArgument"> {
  readonly value: string;
}

export interface MissingArgument extends ProblemAt<"MissingArgument"> {
  readonly name: string;
}

export type UsageProblem =
  | UnknownCommand
  | UnknownFlag
  | MissingValue
  | DetachedValue
  | InvalidChoice
  | NotANumber
  | UnexpectedArgument
  | MissingArgument;

export type CommandLine =
  | { readonly _tag: "Help"; readonly path: ReadonlyArray<string> }
  | { readonly _tag: "Invalid"; readonly problem: UsageProblem }
  | { readonly _tag: "Run"; readonly path: ReadonlyArray<string> };

export interface ProblemNaming {
  readonly command: (path: ReadonlyArray<string>) => string;
  readonly help: (path: ReadonlyArray<string>) => string;
}

export interface HelpStyle {
  readonly heading: (text: string) => string;
  readonly accent: (text: string) => string;
  readonly dim: (text: string) => string;
}

export type HelpRow = readonly [left: string, right: string];
