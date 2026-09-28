import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { BunContext, BunRuntime } from "@effect/platform-bun";
import { Console, Effect, Either } from "effect";
import { selectChecks } from "#checks/selection";
import { runCommand } from "#process";
import { StackConfigurationError } from "#types";

const cwd = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

const program = Effect.gen(function* () {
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
        },
      }),
    catch: (error) => new StackConfigurationError({ message: String(error) }),
  });
  const [kind] = positionals;
  if ((kind !== "test" && kind !== "typecheck") || positionals.length !== 1) {
    return yield* new StackConfigurationError({
      message: "Expected test or typecheck, with --base, --ci, --full, --list or --paths",
    });
  }

  const task = `${kind}${values.ci ? ":ci" : ""}`;
  const selection = yield* selectChecks({
    cwd,
    base: values.base,
    full: values.full,
    tests: kind === "test",
  }).pipe(Effect.either);

  if (Either.isLeft(selection)) {
    yield* Console.error(
      `Affected selection failed; running all checks: ${String(selection.left)}`,
    );
    if (values.paths) return yield* Console.log("*");
    if (values.list)
      return yield* Console.log(JSON.stringify({ full: true, reason: String(selection.left) }));

    return yield* runCommand({ command: "pnpm", args: [task], cwd });
  }

  const selected = selection.right;
  yield* Console.error(
    `Affected ${kind}: ${selected.projects.length} packages, ${selected.changed.length} changed files, base ${selected.base}`,
  );
  yield* Effect.forEach(selected.reasons, (reason) => Console.error(reason));

  if (values.paths)
    return yield* Console.log(selected.projects.map((project) => project.directory).join("\n"));
  if (values.list) return yield* Console.log(JSON.stringify(selected, null, 2));

  if (kind === "test") {
    yield* runCommand({ command: "pnpm", args: ["test:contracts"], cwd });
  }

  const runnable = selected.projects.filter((project) => project.scripts[task]);
  if (!runnable.length) return yield* Console.error("No affected checks.");

  const full = runnable.filter(
    (project) => kind === "typecheck" || selected.full.includes(project.name),
  );
  const related = runnable.filter((project) => !full.includes(project));
  const groups = [
    { task, projects: full, inputs: [] },
    {
      task: `test:changed${values.ci ? ":ci" : ""}`,
      projects: related,
      inputs: ["--", ...selected.related],
    },
  ];
  const results = yield* Effect.forEach(
    groups.filter((group) => group.projects.length),
    (group) =>
      runCommand({
        command: "pnpm",
        args: [
          "exec",
          "turbo",
          "run",
          group.task,
          "--continue=dependencies-successful",
          ...(values.ci && kind === "test" ? ["--concurrency=1"] : []),
          ...group.projects.map((project) => `--filter=${project.name}`),
          ...group.inputs,
        ],
        cwd,
      }).pipe(Effect.either),
  );
  const failed = results.find(Either.isLeft);
  if (failed) return yield* failed.left;
});

program.pipe(Effect.provide(BunContext.layer), BunRuntime.runMain);
