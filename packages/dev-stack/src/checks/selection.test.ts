import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { needsFullTests, supportsRelated } from "#checks/rules";
import { selectChecks } from "#checks/selection";
import { readCommand, runCommandResult } from "#process";

it.scopedLive(
  "selects transitive consumers and fails open on unsafe inputs",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const temporaryDirectory = yield* fs.makeTempDirectoryScoped();
      const cwd = yield* fs.realPath(temporaryDirectory);
      const write = (file: string, contents: string) =>
        fs.writeFileString(join(cwd, file), contents);
      const git = (args: readonly string[]) => readCommand({ command: "git", args, cwd });
      const names = ["shared", "middle", "app", "unrelated"];
      yield* write("pnpm-workspace.yaml", "packages:\n  - 'packages/*'\n");
      yield* write("package.json", JSON.stringify({ name: "fixture", private: true }));
      yield* Effect.forEach(names, (name, index) =>
        Effect.gen(function* () {
          yield* fs.makeDirectory(join(cwd, "packages", name, "src"), { recursive: true });
          yield* write(
            `packages/${name}/package.json`,
            JSON.stringify({
              name: `@fixture/${name}`,
              exports: "./src/index.ts",
              dependencies:
                index === 1 || index === 2
                  ? { [`@fixture/${names[index - 1]}`]: "workspace:*" }
                  : {},
              scripts: {
                test: "vitest run",
                "test:changed": "vitest related --run",
                typecheck: "tsgo --noEmit",
              },
            }),
          );
          yield* write(`packages/${name}/src/index.ts`, "export const value = 1;\n");
        }),
      );
      yield* write(
        "packages/unrelated/src/contract.test.ts",
        'import { readFileSync } from "node:fs";',
      );
      yield* git(["init", "--quiet"]);
      yield* git(["add", "."]);
      yield* git([
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--quiet",
        "-m",
        "fixture",
      ]);
      const base = yield* git(["rev-parse", "HEAD"]);
      const select = (includeTests = false) =>
        selectChecks({ cwd, base, tests: includeTests, full: false });
      expect((yield* select()).projects).toEqual([]);

      yield* fs.remove(join(cwd, "packages/shared/src/index.ts"));
      const deletedSource = yield* select(true);
      expect([...deletedSource.full].sort()).toEqual([
        "@fixture/app",
        "@fixture/middle",
        "@fixture/shared",
      ]);
      expect(deletedSource.related).not.toContain(join(cwd, "packages/shared/src/index.ts"));
      expect(deletedSource.related).toContain(join(cwd, "packages/unrelated/src/contract.test.ts"));
      expect((yield* select()).projects.map((entry) => entry.name).sort()).toEqual([
        "@fixture/app",
        "@fixture/middle",
        "@fixture/shared",
      ]);
      yield* write("packages/shared/src/index.ts", "export const value = 1;\n");

      yield* fs.remove(join(cwd, "packages/unrelated/src/contract.test.ts"));
      const deletedTest = yield* select(true);
      expect(deletedTest.projects.map((entry) => entry.name)).toEqual(["@fixture/unrelated"]);
      expect(deletedTest.full).toEqual(["@fixture/unrelated"]);
      expect(deletedTest.related).toEqual([]);
      yield* write(
        "packages/unrelated/src/contract.test.ts",
        'import { readFileSync } from "node:fs";',
      );

      yield* write("tooling.config.ts", "export default {};\n");
      expect((yield* select(true)).full).toHaveLength(4);
      yield* fs.remove(join(cwd, "tooling.config.ts"));

      const unrelatedManifest = yield* fs.readFileString(
        join(cwd, "packages/unrelated/package.json"),
      );
      yield* fs.remove(join(cwd, "packages/unrelated"), { recursive: true });
      const removedWorkspace = yield* select(true);
      expect(removedWorkspace.full).toHaveLength(3);
      expect(removedWorkspace.reasons).toContain("Shared input: packages/unrelated/package.json");
      yield* fs.makeDirectory(join(cwd, "packages/unrelated/src"), { recursive: true });
      yield* write("packages/unrelated/package.json", unrelatedManifest);
      yield* write("packages/unrelated/src/index.ts", "export const value = 1;\n");
      yield* write(
        "packages/unrelated/src/contract.test.ts",
        'import { readFileSync } from "node:fs";',
      );

      yield* write("packages/shared/src/index.ts", "export const value = 2;\n");
      const typechecks = yield* select();
      expect(typechecks.projects.map((entry) => entry.name).sort()).toEqual([
        "@fixture/app",
        "@fixture/middle",
        "@fixture/shared",
      ]);
      expect(typechecks.full).toEqual([]);
      const tests = yield* select(true);
      expect(tests.projects).toHaveLength(4);
      expect(tests.related).toContain(join(cwd, "packages/unrelated/src/contract.test.ts"));
      yield* git(["add", "packages/shared/src/index.ts"]);
      expect((yield* select()).changed).toContain("packages/shared/src/index.ts");

      yield* write("packages/unrelated/src/new.test.ts", 'import { expect, test } from "vitest";');
      expect((yield* select()).projects).toHaveLength(4);
      yield* write("packages/shared/vitest.config.ts", "export default {};\n");
      expect([...(yield* select()).full].sort()).toEqual([
        "@fixture/app",
        "@fixture/middle",
        "@fixture/shared",
      ]);
      yield* git(["mv", "packages/middle/src/index.ts", "packages/middle/src/renamed.ts"]);
      const renamed = yield* select();
      expect([...renamed.full].sort()).toEqual([
        "@fixture/app",
        "@fixture/middle",
        "@fixture/shared",
      ]);
      expect(renamed.reasons).toContain("Deleted: packages/middle/src/index.ts");
      expect(
        (yield* selectChecks({ cwd, base: "missing-ref", tests: false, full: false })).full,
      ).toHaveLength(4);
      expect((yield* selectChecks({ cwd, base, tests: false, full: true })).full).toHaveLength(4);

      const project = typechecks.projects.find((entry) => entry.name === "@fixture/shared");
      expect(project).toBeDefined();
      if (!project) return;

      expect(needsFullTests("packages/shared/src/schema.prisma", project)).toBe(true);
      expect(needsFullTests("packages/shared/lib/authFetchOptions.ts", project)).toBe(false);
      expect(needsFullTests("packages/shared/src/testSetup/videoPlayerMock.ts", project)).toBe(
        true,
      );
      expect(
        needsFullTests("packages/shared/src/index.ts", {
          ...project,
          scripts: { codegen: "generate" },
        }),
      ).toBe(true);
      expect(
        supportsRelated({ ...project, scripts: { test: "vitest run && jest" } }, [
          "packages/shared/src/index.ts",
        ]),
      ).toBe(false);
      const jest = {
        ...project,
        scripts: { test: "jest", "test:changed": "jest --findRelatedTests" },
      };
      expect(supportsRelated(jest, ["packages/shared/src/index.ts"])).toBe(true);
      expect(supportsRelated(jest, ["packages/middle/src/index.ts"])).toBe(false);
      expect(
        supportsRelated(
          { ...project, scripts: { test: "vitest run" }, name: "@reintersect/sdk-playground" },
          ["packages/sdk/src/index.ts"],
        ),
      ).toBe(false);
      const repository = fileURLToPath(new URL("../../../..", import.meta.url));
      yield* fs.makeDirectory(join(cwd, "node_modules/@fixture"), { recursive: true });
      yield* fs.symlink(join(cwd, "packages/shared"), join(cwd, "node_modules/@fixture/shared"));
      yield* fs.symlink(join(repository, "node_modules/vitest"), join(cwd, "node_modules/vitest"));
      yield* write(
        "packages/shared/src/direct.test.ts",
        'import { test, expect } from "vitest"; import { value } from "./index"; test("direct", () => expect(value).toBe(2));',
      );
      yield* write("packages/app/src/wrapper.ts", 'export { value } from "@fixture/shared";');
      yield* write(
        "packages/app/src/consumer.test.ts",
        'import { test, expect } from "vitest"; import { value } from "./wrapper"; test("consumer", () => expect(value).toBe(2));',
      );
      yield* write(
        "packages/unrelated/src/unrelated.test.ts",
        'import { test } from "vitest"; test("unrelated", () => { throw new Error("Must not run"); });',
      );
      yield* write(
        "vitest.config.mjs",
        `export default ${JSON.stringify({ root: cwd, test: { include: ["**/direct.test.ts", "**/consumer.test.ts", "**/unrelated.test.ts"] } })};`,
      );
      const result = yield* runCommandResult({
        cwd,
        command: join(repository, "node_modules/.bin/vitest"),
        args: [
          "related",
          "--run",
          "--config",
          join(cwd, "vitest.config.mjs"),
          "--reporter=json",
          "--outputFile",
          join(cwd, "test-results.json"),
          join(cwd, "packages/shared/src/index.ts"),
        ],
      });
      expect(result.exitCode, result.stderr).toBe(0);
      const report = yield* Schema.decodeUnknown(
        Schema.parseJson(
          Schema.Struct({
            testResults: Schema.Array(Schema.Struct({ name: Schema.String })),
          }),
        ),
      )(yield* fs.readFileString(join(cwd, "test-results.json")));
      expect(report.testResults.map((entry) => entry.name).sort()).toEqual([
        join(cwd, "packages/app/src/consumer.test.ts"),
        join(cwd, "packages/shared/src/direct.test.ts"),
      ]);

      yield* write(
        "packages/app/src/caller.ts",
        'import { value } from "@fixture/shared"; export const text: string = value;',
      );
      yield* write(
        "packages/app/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            noEmit: true,
            strict: true,
            skipLibCheck: true,
            types: [],
            target: "esnext",
            module: "esnext",
            moduleResolution: "bundler",
          },
          files: ["src/caller.ts"],
        }),
      );
      const typecheck = yield* runCommandResult({
        cwd,
        command: join(repository, "node_modules/.bin/tsgo"),
        args: ["--project", "packages/app/tsconfig.json", "--pretty", "false"],
      });
      expect(typecheck.exitCode).not.toBe(0);
      expect(typecheck.stdout).toMatch(/src\/caller\.ts\(1,\d+\): error TS2322/);
    }).pipe(Effect.provide(BunContext.layer)),
  30_000,
);

it.scopedLive(
  "scopes declared readers while preserving deleted cross-workspace inputs and unknown readers",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const cwd = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
      const write = (file: string, source: string) =>
        fs
          .makeDirectory(join(cwd, file, ".."), { recursive: true })
          .pipe(Effect.andThen(fs.writeFileString(join(cwd, file), source)));
      const git = (args: readonly string[]) => readCommand({ command: "git", args, cwd });
      const reader = "packages/zero/src/__test__/notificationCompatibilityMigration.test.ts";
      const readerSource = yield* fs.readFileString(
        join(fileURLToPath(new URL("../../../..", import.meta.url)), reader),
      );
      const migration = "packages/database/prisma/migrations/example/migration.sql";
      const plain = "packages/unrelated/src/value.ts";
      yield* write("pnpm-workspace.yaml", "packages:\n  - 'packages/*'\n");
      yield* write("package.json", JSON.stringify({ name: "fixture", private: true }));
      yield* Effect.forEach(["database", "zero", "unrelated"], (name) =>
        write(
          `packages/${name}/package.json`,
          JSON.stringify({
            name: `@fixture/${name}`,
            scripts: { test: "vitest run", "test:changed": "vitest related --run" },
          }),
        ),
      );
      yield* write(reader, readerSource);
      yield* write(migration, "SELECT 1;");
      yield* write(plain, "export const value = 1;");
      yield* git(["init", "--quiet"]);
      yield* git(["add", "."]);
      yield* git([
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--quiet",
        "-m",
        "fixture",
      ]);
      const base = yield* git(["rev-parse", "HEAD"]);
      const select = () => selectChecks({ cwd, base, tests: true, full: false });

      yield* write(plain, "export const value = 2;");
      const unrelated = yield* select();
      expect(unrelated.projects.map(({ name }) => name)).toEqual(["@fixture/unrelated"]);
      expect(unrelated.related).toEqual([join(cwd, plain)]);

      yield* write(migration, "SELECT 2;");
      const changedInput = yield* select();
      expect(changedInput.projects.map(({ name }) => name).sort()).toEqual([
        "@fixture/database",
        "@fixture/unrelated",
        "@fixture/zero",
      ]);
      expect(changedInput.related).toContain(join(cwd, reader));
      expect(changedInput.full).toEqual(["@fixture/database"]);

      yield* fs.remove(join(cwd, migration));
      const deletedInput = yield* select();
      expect(deletedInput.related).toContain(join(cwd, reader));
      expect(deletedInput.related).not.toContain(join(cwd, migration));
      expect(deletedInput.full).toEqual(["@fixture/database"]);

      yield* write(migration, "SELECT 1;");
      yield* write(reader, 'import { readFileSync } from "node:fs"; readFileSync(path);');
      expect((yield* select()).related).toContain(join(cwd, reader));
      yield* write(reader, readerSource);

      const unknown = "packages/zero/src/new-reader.test.ts";
      yield* write(unknown, 'import { readFileSync } from "node:fs"; readFileSync(path);');
      yield* git(["add", unknown]);
      yield* git([
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--quiet",
        "-m",
        "unknown reader",
      ]);
      const unknownSelection = yield* selectChecks({ cwd, base: "HEAD", tests: true, full: false });
      expect(unknownSelection.projects.map(({ name }) => name).sort()).toEqual([
        "@fixture/unrelated",
        "@fixture/zero",
      ]);
      expect(unknownSelection.related).toContain(join(cwd, unknown));
      expect(unknownSelection.related).not.toContain(join(cwd, reader));
    }).pipe(Effect.provide(BunContext.layer)),
  30_000,
);
