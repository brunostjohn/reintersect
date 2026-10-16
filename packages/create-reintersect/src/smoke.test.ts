import type { Stack } from "./types";
import { FileSystem, Path } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { checkProject } from "@reintersect/sdk/internal/check-project";
import { Array, Effect, Layer, Option, Record, Schema } from "effect";
import { generateProject } from "#templates/index";
import { CreateEnvironment } from "./environment";
import { ProcessRunner, ProcessRunnerLive } from "./runner";
import { probesFor } from "./smokeProbes";
import { writeProject } from "./steps";
import { ALL_STACKS, stackLabel, testPlan } from "./testFixtures";

const SMOKE_TIMEOUT = 120_000;

const TsconfigPathsSchema = Schema.parseJson(
  Schema.Struct({
    compilerOptions: Schema.Struct({
      paths: Schema.optionalWith(
        Schema.Record({ key: Schema.String, value: Schema.Array(Schema.String) }),
        { default: () => ({}) },
      ),
    }),
  }),
);

type TsconfigPaths = Record.ReadonlyRecord<string, ReadonlyArray<string>>;

const readPaths = Effect.fn("smoke.readPaths")(function* (tsconfig: string) {
  const fs = yield* FileSystem.FileSystem;

  const { compilerOptions } = yield* Schema.decodeUnknown(TsconfigPathsSchema)(
    yield* fs.readFileString(tsconfig),
  );

  return compilerOptions.paths;
});

const TestEnvironment = Layer.succeed(CreateEnvironment, {
  argv: [],
  cwd: ".",
  interactive: false,
  windows: false,
  userAgent: Option.none(),
});

const SmokeLive = ProcessRunnerLive.pipe(
  Layer.provideMerge(TestEnvironment),
  Layer.provideMerge(NodeContext.layer),
);

const packageRoot = Effect.gen(function* () {
  const path = yield* Path.Path;

  return path.dirname(yield* path.fromFileUrl(new URL(".", import.meta.url)));
});

const sdkPaths = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const root = yield* packageRoot;
  const sdkRoot = yield* fs.realPath(path.join(root, "node_modules", "@reintersect", "sdk"));
  const paths = yield* readPaths(path.join(sdkRoot, "tsconfig.json"));

  return Record.filterMap(paths, (targets, key) =>
    key.startsWith("@reintersect/sdk")
      ? Option.some(Array.map(targets, (target) => path.join(sdkRoot, target)))
      : Option.none(),
  );
});

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/gu, "\\$&");

const aliasOf = (directory: string, key: string, target: string) =>
  key.endsWith("/*")
    ? {
        find: `^${escapeRegExp(key.slice(0, -1))}(.*)$`,
        replacement: `${directory}/${target.replace(/^\.\//u, "").slice(0, -1)}$1`,
      }
    : { find: `^${escapeRegExp(key)}$`, replacement: target };

const vitestConfig = (directory: string, paths: TsconfigPaths) => {
  const aliases = Array.map(Record.toEntries(paths), ([key, [target = ""]]) =>
    aliasOf(directory, key, target),
  );

  return `const ALIASES = ${JSON.stringify(aliases)};

export default {
  resolve: {
    alias: ALIASES.map(({ find, replacement }) => ({ find: new RegExp(find), replacement })),
  },
  test: {
    server: { deps: { inline: ["@effect/vitest"] } },
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
};
`;
};

const scaffold = Effect.fn("smoke.scaffold")(function* (stack: Stack) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const root = yield* packageRoot;
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "create-reintersect-smoke-" });
  const paths = yield* sdkPaths;

  yield* writeProject(directory, generateProject(testPlan({ stack, directory })));

  const templatePaths = yield* readPaths(path.join(directory, "tsconfig.json"));

  yield* fs.symlink(path.join(root, "node_modules"), path.join(directory, "node_modules"));
  yield* fs.writeFileString(
    path.join(directory, "tsconfig.smoke.json"),
    JSON.stringify({
      extends: "./tsconfig.json",
      compilerOptions: { incremental: false, paths: { ...templatePaths, ...paths } },
    }),
  );
  yield* fs.writeFileString(
    path.join(directory, "vitest.smoke.config.mjs"),
    vitestConfig(directory, { ...templatePaths, ...paths }),
  );
  yield* Effect.forEach(
    probesFor(stack),
    (probe) => fs.writeFileString(path.join(directory, probe.path), probe.content),
    { discard: true },
  );
  return { root, directory, paths };
});

const esbuildAliases = (paths: TsconfigPaths) =>
  Record.filterMap(paths, (targets, key) =>
    key.includes("*") ? Option.none() : Array.head(targets),
  );

const RESULTS_FILE = "vitest-results.json";

const GENERATED_TESTS = 6;

const TestReportSchema = Schema.parseJson(
  Schema.Struct({
    numPassedTests: Schema.Number,
    numFailedTests: Schema.Number,
    testResults: Schema.Array(
      Schema.Struct({
        name: Schema.String,
        message: Schema.optional(Schema.String),
        assertionResults: Schema.Array(
          Schema.Struct({ fullName: Schema.String, failureMessages: Schema.Array(Schema.String) }),
        ),
      }),
    ),
  }),
);

const readReport = Effect.fn("smoke.readReport")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const { numPassedTests, numFailedTests, testResults } = yield* Schema.decodeUnknown(
    TestReportSchema,
  )(yield* fs.readFileString(path.join(directory, RESULTS_FILE)));
  const failures = Array.flatMap(testResults, ({ name, message, assertionResults }) => [
    ...(message ? [`${name}: ${message}`] : []),
    ...Array.flatMap(assertionResults, ({ fullName, failureMessages }) =>
      Array.map(failureMessages, (failure) => `${fullName}: ${failure}`),
    ),
  ]);

  return { numPassedTests, numFailedTests, failures };
});

const binary = Effect.fn("smoke.binary")(function* (root: string, name: string) {
  const path = yield* Path.Path;

  return path.join(root, "node_modules", ".bin", name);
});

const runIn = Effect.fn("smoke.run")(function* (
  directory: string,
  command: string,
  args: ReadonlyArray<string>,
) {
  const runner = yield* ProcessRunner;

  return yield* runner.run({ command, args, cwd: directory, output: "capture" });
});

layer(SmokeLive, { timeout: SMOKE_TIMEOUT })("generated projects", (it) => {
  Array.forEach(ALL_STACKS, (stack) =>
    it.scoped(
      `${stackLabel(stack)} typechecks, passes its own tests and reintersect check`,
      () =>
        Effect.gen(function* () {
          const { directory, root, paths } = yield* scaffold(stack);

          const check = yield* checkProject({ root: directory, alias: esbuildAliases(paths) });
          const problems = Array.filter(check.findings, ({ severity }) => severity !== "info");

          expect(problems).toEqual([]);

          const typecheck = yield* runIn(directory, yield* binary(root, "tsgo"), [
            "-p",
            "tsconfig.smoke.json",
            "--noEmit",
          ]);
          const tests = yield* runIn(directory, yield* binary(root, "vitest"), [
            "run",
            "--config",
            "vitest.smoke.config.mjs",
            "--reporter=json",
            `--outputFile=${RESULTS_FILE}`,
          ]);
          const report = yield* readReport(directory);

          expect(typecheck.output).toBe("");
          expect(typecheck.exitCode).toBe(0);
          expect(report).toEqual({
            numPassedTests:
              GENERATED_TESTS +
              Array.reduce(probesFor(stack), 0, (sum, probe) => sum + probe.tests),
            numFailedTests: 0,
            failures: [],
          });
          expect(tests.exitCode, tests.output).toBe(0);
        }),
      SMOKE_TIMEOUT,
    ),
  );
});
