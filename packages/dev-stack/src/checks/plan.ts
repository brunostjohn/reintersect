import { relative, resolve } from "node:path";
import { FileSystem } from "@effect/platform";
import { Console, Effect, Option, Schema } from "effect";
import { cachedShards, packRunners } from "#checks/cache";
import { affectedJobs } from "#checks/jobs";
import { ownerOf } from "#checks/rules";
import { CheckPlan, type CheckSelection, MAX_UNIT_SHARDS } from "#checks/types";
import { readCommand } from "#process";
import { StackConfigurationError } from "#types";

export const TEST_FILES_PER_SHARD = 80;

const mapSelectionPaths = (selection: CheckSelection | null, transform: (path: string) => string) =>
  selection && {
    ...selection,
    related: selection.related.map(transform),
    projects: selection.projects.map((project) => ({ ...project, path: transform(project.path) })),
  };

interface PlanChecksOptions {
  readonly cwd: string;
  readonly selection: CheckSelection | null;
  readonly buildSelection: CheckSelection | null;
}

export const planChecks = Effect.fn("checks.plan")(function* ({
  cwd,
  selection,
  buildSelection,
}: PlanChecksOptions) {
  if (!selection)
    return {
      selection: null,
      shardCount: MAX_UNIT_SHARDS,
      buildSelection: mapSelectionPaths(buildSelection, (path) => relative(cwd, path)),
      jobs: affectedJobs(buildSelection),
    } satisfies CheckPlan;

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
    selection: mapSelectionPaths(selection, (path) => relative(cwd, path)),
    buildSelection: mapSelectionPaths(buildSelection, (path) => relative(cwd, path)),
    jobs: affectedJobs(buildSelection),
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
  return {
    ...plan,
    selection: mapSelectionPaths(plan.selection, (path) => resolve(options.cwd, path)),
    buildSelection: mapSelectionPaths(plan.buildSelection, (path) => resolve(options.cwd, path)),
  };
});

interface WritePlanOptions {
  readonly cwd: string;
  readonly path: string;
  readonly selection: CheckSelection | null;
  readonly buildSelection: CheckSelection | null;
}

export const writePlan = Effect.fn("checks.writePlan")(function* (options: WritePlanOptions) {
  const fs = yield* FileSystem.FileSystem;

  const plan = yield* planChecks(options).pipe(Effect.flatMap(Schema.validate(CheckPlan)));
  const cached =
    options.selection && plan.shardCount > 1
      ? yield* cachedShards({
          cwd: options.cwd,
          selection: options.selection,
          shardCount: plan.shardCount,
        })
      : Option.none();
  const runners = Option.match(cached, {
    onNone: () => Array.from({ length: plan.shardCount }, (_, index) => [index + 1]),
    onSome: packRunners,
  });
  yield* fs.writeFileString(options.path, JSON.stringify(plan));
  yield* Console.error(
    `Unit test plan: ${plan.shardCount} shards on ${runners.length} runners, ${plan.selection?.projects.length ?? "all"} packages`,
  );
  return JSON.stringify({
    include: runners.map((shards, index) => ({
      runner: index + 1,
      runnerTotal: runners.length,
      shards: shards.map((shard) => `${shard}/${plan.shardCount}`).join(" "),
    })),
  });
});
