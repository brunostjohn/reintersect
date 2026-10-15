import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { BunContext, BunRuntime } from "@effect/platform-bun";
import { Console, Effect, Either, Option, Schema } from "effect";
import { readPlan, writePlan } from "#checks/plan";
import { runsRootChecks, shardInputs, turboRunArgs } from "#checks/runner";
import { selectChecks } from "#checks/selection";
import { Shard } from "#checks/types";
import { runCommand } from "#process";
import { StackConfigurationError } from "#types";

const cwd = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

const readOptions = Effect.gen(function* () {
  const { values, positionals } = yield* Effect.try({
    try: () =>
      parseArgs({
        args: process.argv.slice(2),
        allowPositionals: true,
        options: {
          base: { type: "string", default: "origin/dev" },
          ci: { type: "boolean", default: false },
          full: { type: "boolean", default: false },
          list: { type: "boolean", default: false },
          paths: { type: "boolean", default: false },
          shard: { type: "string" },
          "write-plan": { type: "string" },
          "read-plan": { type: "string" },
        },
      }),
    catch: (error) => new StackConfigurationError({ message: String(error) }),
  });
  const [kind] = positionals;
  if ((kind !== "test" && kind !== "typecheck" && kind !== "build") || positionals.length !== 1) {
    return yield* new StackConfigurationError({
      message:
        "Expected test, typecheck or build, with --base, --ci, --full, --list, --paths or --shard <index>/<count>; test --ci also accepts --write-plan or --read-plan <path>",
    });
  }

  const shard = yield* Schema.decodeUnknown(Schema.OptionFromUndefinedOr(Shard))(values.shard).pipe(
    Effect.catchTag(
      "ParseError",
      () =>
        new StackConfigurationError({
          message: `Expected --shard <index>/<count> with index from 1 to count, got ${values.shard}`,
        }),
    ),
  );
  if (Option.isSome(shard) && (kind !== "test" || !values.ci)) {
    return yield* new StackConfigurationError({ message: "--shard applies only to test --ci" });
  }

  if (values["write-plan"] || values["read-plan"]) {
    if (
      !values.ci ||
      (kind !== "test" && !(kind === "build" && values["read-plan"])) ||
      values.list ||
      values.paths ||
      (values["read-plan"] && values.full) ||
      (values["write-plan"] && (values["read-plan"] || Option.isSome(shard)))
    ) {
      return yield* new StackConfigurationError({
        message:
          "Writing plans requires test --ci; reading plans requires test or build --ci; write-plan cannot use read-plan or shard; read-plan cannot use full; plans cannot use list or paths",
      });
    }
  }

  const saved = values["read-plan"]
    ? yield* readPlan({
        cwd,
        path: values["read-plan"],
        shardCount: Option.getOrUndefined(shard)?.count,
      })
    : undefined;

  return { ...values, kind, shard, saved };
});

const program = Effect.gen(function* () {
  const { kind, shard, saved, ...values } = yield* readOptions;

  const suffix = values.ci && kind !== "build" ? ":ci" : "";
  const task = `${kind}${suffix}`;
  const serial = values.ci && kind === "test";
  const runnerInputs = shardInputs(shard);
  const rootChecks =
    kind === "test" && runsRootChecks(shard)
      ? runCommand({ command: "pnpm", args: ["test:contracts"], cwd })
      : Effect.void;
  const selection = saved
    ? Either.fromNullable(
        kind === "build" ? saved.buildSelection : saved.selection,
        () => new StackConfigurationError({ message: "Planning failed; full coverage requested" }),
      )
    : yield* selectChecks({
        cwd,
        base: values.base,
        full: values.full,
        tests: kind === "test",
      }).pipe(Effect.either);

  if (values["write-plan"]) {
    yield* Either.match(selection, {
      onLeft: (error) => Console.error(String(error)),
      onRight: () => Effect.void,
    });
    return yield* writePlan({
      cwd,
      path: values["write-plan"],
      selection: Either.getOrNull(selection),
      buildSelection: yield* selectChecks({
        cwd,
        base: values.base,
        full: values.full,
        tests: false,
      }).pipe(Effect.either, Effect.map(Either.getOrNull)),
    }).pipe(Effect.flatMap(Console.log));
  }

  if (Either.isLeft(selection)) {
    yield* Console.error(
      `Affected selection failed; running all checks: ${String(selection.left)}`,
    );
    if (values.paths) return yield* Console.log("*");
    if (values.list)
      return yield* Console.log(JSON.stringify({ full: true, reason: String(selection.left) }));
    if (Option.isNone(shard)) return yield* runCommand({ command: "pnpm", args: [task], cwd });

    yield* rootChecks;
    return yield* runCommand({
      command: "pnpm",
      args: turboRunArgs({ task, serial, projects: [], inputs: runnerInputs }),
      cwd,
    });
  }

  const selected = selection.right;
  yield* Console.error(
    `Affected ${kind}: ${selected.projects.length} packages, ${selected.changed.length} changed files, base ${selected.base}`,
  );
  yield* Effect.forEach(selected.reasons, (reason) => Console.error(reason));

  if (values.paths)
    return yield* Console.log(selected.projects.map((project) => project.directory).join("\n"));
  if (values.list) return yield* Console.log(JSON.stringify(selected, null, 2));

  yield* rootChecks;

  const runnable = selected.projects.filter((project) => project.scripts[task]);
  if (!runnable.length) return yield* Console.error("No affected checks.");

  const full = runnable.filter(
    (project) => kind !== "test" || selected.full.includes(project.name),
  );
  const related = runnable.filter((project) => !full.includes(project));
  const groups = [
    { task, projects: full, inputs: runnerInputs },
    {
      task: `test:changed${suffix}`,
      projects: related,
      inputs: [...runnerInputs, ...selected.related],
    },
  ];
  const results = yield* Effect.forEach(
    groups.filter((group) => group.projects.length),
    (group) =>
      runCommand({
        command: "pnpm",
        args: turboRunArgs({
          task: group.task,
          serial,
          projects: group.projects.map((project) => project.name),
          inputs: group.inputs,
        }),
        cwd,
      }).pipe(Effect.either),
  );
  const failed = results.find(Either.isLeft);
  if (failed) return yield* failed.left;
});

program.pipe(Effect.provide(BunContext.layer), BunRuntime.runMain);
