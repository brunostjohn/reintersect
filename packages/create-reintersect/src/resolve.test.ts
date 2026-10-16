import type { CreateFlags, PackageManagerChoice } from "./types";
import { FileSystem, Path } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { Effect, Exit, Option, Ref } from "effect";
import { CreateDirectoryNotEmptyError, CreateSchemaNotApplicableError } from "./errors";
import { resolveAnswers } from "./resolve";
import { makeTestLayers, type PromptScript } from "./testLayers";

const NO_FLAGS: CreateFlags = {
  directory: Option.none(),
  template: Option.none(),
  schema: Option.none(),
  packageManager: Option.none(),
  yes: false,
  noInstall: false,
  noGit: false,
  login: false,
  dev: false,
};

const PNPM: PackageManagerChoice = { name: "pnpm", version: Option.some("10.4.0") };

interface ResolveCase {
  readonly flags?: Partial<CreateFlags>;
  readonly interactive: boolean;
  readonly script?: PromptScript;
}

const resolveIn = ({ flags = {}, interactive, script }: ResolveCase) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "create-reintersect-resolve-" });
    const { layer: testLayer, record } = yield* makeTestLayers({ environment: { cwd }, script });
    const exit = yield* resolveAnswers({
      flags: { ...NO_FLAGS, ...flags },
      interactive,
      cwd,
      detected: PNPM,
    }).pipe(Effect.provide(testLayer), Effect.exit);

    return { cwd, exit, asked: yield* Ref.get(record.asked) };
  });

layer(NodeContext.layer)("resolveAnswers", (it) => {
  it.scoped("uses the defaults without asking when not interactive", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;

      const { asked, cwd, exit } = yield* resolveIn({ interactive: false });

      expect(asked).toEqual([]);
      expect(exit).toEqual(
        Exit.succeed({
          directory: path.join(cwd, "my-reintersect-app"),
          name: {
            packageName: "my-reintersect-app",
            slug: "my-reintersect-app",
            title: "My Reintersect App",
          },
          stack: { template: "hosted", schema: "zod" },
          packageManager: PNPM,
        }),
      );
    }),
  );

  it.scoped("asks every question in order when interactive", () =>
    Effect.gen(function* () {
      const { asked, exit } = yield* resolveIn({
        interactive: true,
        script: { texts: ["Launch Tasks"], selects: ["next", "zod", "bun"] },
      });

      expect(asked).toEqual([
        "What's your app called?",
        "How should your app run?",
        "Which schema library?",
        "Which package manager?",
      ]);
      expect(
        Exit.map(exit, ({ name, stack, packageManager }) => ({ name, stack, packageManager })),
      ).toEqual(
        Exit.succeed({
          name: { packageName: "launch-tasks", slug: "launch-tasks", title: "Launch Tasks" },
          stack: { template: "next", schema: "zod" },
          packageManager: { name: "bun", version: Option.none() },
        }),
      );
    }),
  );

  it.scoped("skips the schema question for the effect template", () =>
    Effect.gen(function* () {
      const { asked, exit } = yield* resolveIn({
        interactive: true,
        flags: { directory: Option.some("tasks"), packageManager: Option.some("pnpm") },
        script: { selects: ["effect"] },
      });

      expect(asked).toEqual(["How should your app run?"]);
      expect(Exit.map(exit, ({ stack, packageManager }) => ({ stack, packageManager }))).toEqual(
        Exit.succeed({ stack: { template: "effect" }, packageManager: PNPM }),
      );
    }),
  );

  it.scoped("never asks for what the flags answer", () =>
    Effect.gen(function* () {
      const { asked, exit } = yield* resolveIn({
        interactive: true,
        flags: {
          directory: Option.some("tasks"),
          template: Option.some("hono-bun"),
          schema: Option.some("valibot"),
          packageManager: Option.some("npm"),
        },
      });

      expect(asked).toEqual([]);
      expect(Exit.map(exit, ({ stack }) => stack)).toEqual(
        Exit.succeed({ template: "hono-bun", schema: "valibot" }),
      );
    }),
  );

  it.scoped("rejects --schema with the effect template", () =>
    Effect.gen(function* () {
      const { exit } = yield* resolveIn({
        interactive: false,
        flags: { template: Option.some("effect"), schema: Option.some("zod") },
      });

      expect(exit).toEqual(Exit.fail(new CreateSchemaNotApplicableError({ schema: "zod" })));
    }),
  );

  it.scoped("asks again for an invalid or taken name", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "create-reintersect-resolve-" });

      yield* fs.makeDirectory(path.join(cwd, "taken"));
      yield* fs.writeFileString(path.join(cwd, "taken", "index.ts"), "");

      const { layer: testLayer, record } = yield* makeTestLayers({
        environment: { cwd },
        script: { texts: ["no!", "taken", "fresh-tasks"], selects: ["hosted", "arktype", "pnpm"] },
      });
      const answers = yield* resolveAnswers({
        flags: NO_FLAGS,
        interactive: true,
        cwd,
        detected: PNPM,
      }).pipe(Effect.provide(testLayer));

      expect(answers.directory).toBe(path.join(cwd, "fresh-tasks"));
      expect(
        (yield* Ref.get(record.asked)).filter((message) => message === "What's your app called?"),
      ).toHaveLength(3);
    }),
  );

  it.scoped("fails on a non-empty directory passed as an argument", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "create-reintersect-resolve-" });

      yield* fs.makeDirectory(path.join(cwd, "taken"));
      yield* fs.writeFileString(path.join(cwd, "taken", "README.md"), "");

      const { layer: testLayer } = yield* makeTestLayers({ environment: { cwd } });
      const exit = yield* resolveAnswers({
        flags: { ...NO_FLAGS, directory: Option.some("taken") },
        interactive: false,
        cwd,
        detected: PNPM,
      }).pipe(Effect.provide(testLayer), Effect.exit);

      expect(exit).toEqual(
        Exit.fail(new CreateDirectoryNotEmptyError({ directory: path.join(cwd, "taken") })),
      );
    }),
  );
});
