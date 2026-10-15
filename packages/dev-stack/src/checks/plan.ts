import { relative, resolve } from "node:path";
import { FileSystem } from "@effect/platform";
import { Console, Effect, Schema } from "effect";
import { ownerOf } from "#checks/rules";
import { CheckPlan, type CheckSelection, MAX_UNIT_SHARDS } from "#checks/types";
import { readCommand } from "#process";
import { StackConfigurationError } from "#types";

export const TEST_FILES_PER_SHARD = 80;

export const planChecks = Effect.fn("checks.plan")(function* (
  cwd: string,
  selection: CheckSelection | null,
) {
  if (!selection) return { selection: null, shardCount: MAX_UNIT_SHARDS } satisfies CheckPlan;

  const runnable = selection.projects.filter((project) => project.scripts["test:ci"]);
  const files = yield* readCommand({
    command: "git",
    args: ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    cwd,
  });
  const testCount = new Set(
    files
      .split("\0")
      .filter(
        (file) =>
          /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) &&
          !file.includes("/e2e/") &&
          ownerOf(file, runnable),
      ),
  ).size;

  return {
    selection: {
      ...selection,
      related: selection.related.map((file) => relative(cwd, file)),
      projects: selection.projects.map((project) => ({
        ...project,
        path: relative(cwd, project.path),
      })),
    },
    shardCount: Math.max(1, Math.min(MAX_UNIT_SHARDS, Math.ceil(testCount / TEST_FILES_PER_SHARD))),
  } satisfies CheckPlan;
});

interface ReadPlanOptions {
  readonly cwd: string;
  readonly path: string;
  readonly shardCount?: number;
}

export const readPlan = Effect.fn("checks.readPlan")(function* (options: ReadPlanOptions) {
  const fs = yield* FileSystem.FileSystem;

  const plan = yield* fs
    .readFileString(options.path)
    .pipe(Effect.flatMap(Schema.decodeUnknown(Schema.parseJson(CheckPlan))));
  if (options.shardCount !== undefined && options.shardCount !== plan.shardCount) {
    return yield* new StackConfigurationError({
      message: "Shard count does not match the saved plan",
    });
  }
  if (!plan.selection) return plan;

  return {
    ...plan,
    selection: {
      ...plan.selection,
      related: plan.selection.related.map((file) => resolve(options.cwd, file)),
      projects: plan.selection.projects.map((project) => ({
        ...project,
        path: resolve(options.cwd, project.path),
      })),
    },
  };
});

interface WritePlanOptions {
  readonly cwd: string;
  readonly path: string;
  readonly selection: CheckSelection | null;
}

export const writePlan = Effect.fn("checks.writePlan")(function* (options: WritePlanOptions) {
  const fs = yield* FileSystem.FileSystem;

  const plan = yield* planChecks(options.cwd, options.selection).pipe(
    Effect.flatMap(Schema.validate(CheckPlan)),
  );
  yield* fs.writeFileString(options.path, JSON.stringify(plan));
  yield* Console.error(
    `Unit test plan: ${plan.shardCount} shards, ${plan.selection?.projects.length ?? "all"} packages`,
  );
  return JSON.stringify({
    include: Array.from({ length: plan.shardCount }, (_, index) => ({
      shardIndex: index + 1,
      shardTotal: plan.shardCount,
    })),
  });
});
