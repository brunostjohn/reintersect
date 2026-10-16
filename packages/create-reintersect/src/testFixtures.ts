import type { PackageManagerChoice, ProjectPlan, Stack } from "./types";
import { Array, Either, Option } from "effect";
import { SCHEMA_LIBRARIES } from "./choices";
import { projectNameOf } from "./names";

export const TEST_SDK_VERSION = "9.8.7";

export const ALL_STACKS: ReadonlyArray<Stack> = [
  ...Array.flatMap(["hosted", "next", "hono-bun"] as const, (template) =>
    Array.map(SCHEMA_LIBRARIES, (schema) => ({ template, schema })),
  ),
  { template: "effect" },
];

export const stackLabel = (stack: Stack) =>
  stack.template === "effect" ? "effect" : `${stack.template} + ${stack.schema}`;

const NPM: PackageManagerChoice = { name: "npm", version: Option.none() };

export interface TestPlanOptions {
  readonly stack: Stack;
  readonly directory?: string;
  readonly packageManager?: PackageManagerChoice;
}

export const testPlan = (options: TestPlanOptions): ProjectPlan => ({
  directory: options.directory ?? "/work/launch-tasks",
  name: Either.getOrThrow(projectNameOf("launch-tasks")),
  stack: options.stack,
  packageManager: options.packageManager ?? NPM,
  sdkVersion: TEST_SDK_VERSION,
});
