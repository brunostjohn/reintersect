import type { WorkflowPackageManager } from "@reintersect/deploy-action/workflow";
import type { Option } from "effect";

export type PromiseTemplate = "hosted" | "next" | "hono-bun";

export type Template = PromiseTemplate | "effect";

export type SchemaLibrary = "arktype" | "zod" | "valibot";

export type SdkEffectPackage =
  | "effect"
  | "@effect/platform"
  | "@effect/platform-node"
  | "@effect/vitest";

export type PackageManager = WorkflowPackageManager;

export type Stack =
  | { readonly template: "effect" }
  | { readonly template: PromiseTemplate; readonly schema: SchemaLibrary };

export interface ProjectName {
  readonly packageName: string;
  readonly title: string;
  readonly slug: string;
}

export interface PackageManagerChoice {
  readonly name: PackageManager;
  readonly version: Option.Option<string>;
}

export interface ProjectPlan {
  readonly directory: string;
  readonly name: ProjectName;
  readonly stack: Stack;
  readonly packageManager: PackageManagerChoice;
  readonly sdkVersion: string;
}

export interface GeneratedFile {
  readonly path: string;
  readonly content: string;
}

export interface CreateFlags {
  readonly directory: Option.Option<string>;
  readonly template: Option.Option<Template>;
  readonly schema: Option.Option<SchemaLibrary>;
  readonly packageManager: Option.Option<PackageManager>;
  readonly yes: boolean;
  readonly noInstall: boolean;
  readonly noGit: boolean;
  readonly login: boolean;
  readonly dev: boolean;
}

export interface Choice<A extends string> {
  readonly value: A;
  readonly label: string;
  readonly hint?: string;
}

export interface TextPrompt {
  readonly message: string;
  readonly placeholder: string;
  readonly error: Option.Option<string>;
}

export interface SelectPrompt<A extends string> {
  readonly message: string;
  readonly choices: ReadonlyArray<Choice<A>>;
  readonly initial: A;
}

export interface ConfirmPrompt {
  readonly message: string;
  readonly initial: boolean;
}

export interface CommandLine {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
}

export type RunOutput = "inherit" | "capture";

export interface RunOptions extends CommandLine {
  readonly cwd: string;
  readonly output: RunOutput;
}

export interface RunResult {
  readonly exitCode: number;
  readonly output: string;
}

export interface NextSteps {
  readonly directory: string;
  readonly commands: ReadonlyArray<string>;
  readonly notes: ReadonlyArray<string>;
}

export interface Launcher {
  readonly command: string;
  readonly flagSeparator: string;
}
