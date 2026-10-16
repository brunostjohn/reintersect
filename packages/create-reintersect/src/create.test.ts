import type { CreateFlags, RunOptions } from "./types";
import { FileSystem, Path } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { expect, layer } from "@effect/vitest";
import { Array, Effect, Option, Ref } from "effect";
import { create } from "./create";
import { commandText } from "./packageManager";
import { makeTestLayers, type PromptScript } from "./testLayers";

const FLAGS: CreateFlags = {
  directory: Option.some("launch-tasks"),
  template: Option.none(),
  schema: Option.none(),
  packageManager: Option.none(),
  yes: true,
  noInstall: false,
  noGit: false,
  login: false,
  dev: false,
};

const OUTSIDE_GIT = 128;

interface CreateCase {
  readonly flags?: Partial<CreateFlags>;
  readonly interactive?: boolean;
  readonly script?: PromptScript;
  readonly exitCodeOf?: (run: RunOptions) => number;
}

const outsideGit = (run: RunOptions) => (Array.contains(run.args, "rev-parse") ? OUTSIDE_GIT : 0);

const createIn = ({
  flags = {},
  interactive = false,
  script,
  exitCodeOf = outsideGit,
}: CreateCase) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "create-reintersect-flow-" });
    const { layer: testLayer, record } = yield* makeTestLayers({
      environment: { cwd, interactive, userAgent: Option.some("pnpm/10.4.0 npm/? node/v24.9.0") },
      script,
      exitCodeOf,
    });

    yield* create({ ...FLAGS, ...flags }).pipe(Effect.provide(testLayer));

    const runs = yield* Ref.get(record.runs);

    return {
      directory: path.join(cwd, "launch-tasks"),
      commands: Array.map(runs, (run) => commandText(run)),
      runs,
      asked: yield* Ref.get(record.asked),
      skipped: yield* Ref.get(record.skipped),
      notes: yield* Ref.get(record.notes),
      nextSteps: yield* Ref.get(record.nextSteps),
    };
  });

layer(NodeContext.layer)("create", (it) => {
  it.scoped("scaffolds, installs and commits under --yes without offering login or dev", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const result = yield* createIn({});

      expect(yield* fs.exists(path.join(result.directory, "src", "app.ts"))).toBe(true);
      expect(result.asked).toEqual([]);
      expect(result.commands).toEqual([
        "pnpm install",
        "git rev-parse --is-inside-work-tree",
        "git init --quiet",
        "git add --all",
        "git commit --quiet --message Initial commit from create-reintersect",
      ]);
      expect(Array.map(result.runs, ({ cwd }) => cwd)).toEqual(
        Array.replicate(result.directory, result.runs.length),
      );
      expect(Option.map(result.nextSteps, ({ commands }) => commands)).toEqual(
        Option.some(["cd launch-tasks", "pnpm exec reintersect login", "pnpm run dev"]),
      );
    }),
  );

  it.scoped("skips install and git when asked and lists the install step", () =>
    Effect.gen(function* () {
      const result = yield* createIn({ flags: { noInstall: true, noGit: true, login: true } });

      expect(result.commands).toEqual([]);
      expect(result.skipped).toEqual(["install", "git"]);
      expect(Option.map(result.nextSteps, ({ commands }) => commands[1])).toEqual(
        Option.some("pnpm install"),
      );
      expect(result.notes).toEqual([
        "Install the dependencies first, then run pnpm exec reintersect login and pnpm run dev.",
      ]);
    }),
  );

  it.scoped("leaves an existing repository alone", () =>
    Effect.gen(function* () {
      const result = yield* createIn({ exitCodeOf: () => 0 });

      expect(result.commands).toEqual(["pnpm install", "git rev-parse --is-inside-work-tree"]);
      expect(result.skipped).toEqual(["git"]);
    }),
  );

  it.scoped("runs login and dev under --yes only with their flags", () =>
    Effect.gen(function* () {
      const result = yield* createIn({ flags: { login: true, dev: true } });

      expect(Array.takeRight(result.commands, 2)).toEqual([
        "pnpm exec reintersect login",
        "pnpm run dev",
      ]);
    }),
  );

  it.scoped("offers login and dev in a terminal and runs what the user accepts", () =>
    Effect.gen(function* () {
      const result = yield* createIn({
        interactive: true,
        flags: { yes: false, template: Option.some("hosted"), schema: Option.some("zod") },
        script: { selects: ["pnpm"], confirms: [true, false] },
      });

      expect(result.asked).toEqual([
        "Which package manager?",
        "Sign in to Reintersect now?",
        "Start the dev server now?",
      ]);
      expect(Array.takeRight(result.commands, 1)).toEqual(["pnpm exec reintersect login"]);
    }),
  );

  it.scoped("stops before dev when sign-in fails", () =>
    Effect.gen(function* () {
      const result = yield* createIn({
        interactive: true,
        flags: { yes: false, template: Option.some("effect"), packageManager: Option.some("npm") },
        script: { confirms: [true] },
        exitCodeOf: (run) => (run.command === "npx" ? 1 : outsideGit(run)),
      });

      expect(Array.takeRight(result.commands, 1)).toEqual(["npx reintersect login"]);
      expect(result.notes).toEqual([
        "Sign-in didn't finish. Run npx reintersect login when you're ready.",
      ]);
    }),
  );
});
