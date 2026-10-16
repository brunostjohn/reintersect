import type { GeneratedFile, ProjectPlan, RunOutput } from "./types";
import { FileSystem, Path } from "@effect/platform";
import { Effect, Option } from "effect";
import { CreateCommandFailedError, CreateWriteFailedError } from "./errors";
import { commandText, installCommand } from "./packageManager";
import { ProcessRunner } from "./runner";

const INITIAL_COMMIT_MESSAGE = "Initial commit from create-reintersect";

export const writeProject = Effect.fn("create.writeProject")(function* (
  directory: string,
  files: ReadonlyArray<GeneratedFile>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  yield* Effect.forEach(
    files,
    (file) => {
      const target = path.join(directory, file.path);

      return fs.makeDirectory(path.dirname(target), { recursive: true }).pipe(
        Effect.zipRight(fs.writeFileString(target, file.content)),
        Effect.mapError(
          (error) => new CreateWriteFailedError({ path: target, detail: error.message }),
        ),
      );
    },
    { discard: true },
  );
});

export const installDependencies = Effect.fn("create.installDependencies")(function* (
  plan: ProjectPlan,
  output: RunOutput,
) {
  const runner = yield* ProcessRunner;

  const line = installCommand(plan.packageManager.name);
  const result = yield* runner.run({ ...line, cwd: plan.directory, output });

  if (result.exitCode !== 0) {
    return yield* new CreateCommandFailedError({
      command: commandText(line),
      exitCode: result.exitCode,
      output: result.output,
    });
  }
});

const GIT_STEPS = [
  { args: ["init", "--quiet"], failure: "git couldn't create the repository" },
  { args: ["add", "--all"], failure: "git couldn't add the files" },
  {
    args: ["commit", "--quiet", "--message", INITIAL_COMMIT_MESSAGE],
    failure: "created without a first commit: set your git name and email, then commit",
  },
];

export const initGit = Effect.fn("create.initGit")(
  function* (directory: string) {
    const runner = yield* ProcessRunner;

    const git = (args: ReadonlyArray<string>) =>
      runner.run({ command: "git", args, cwd: directory, output: "capture" });

    const inside = yield* git(["rev-parse", "--is-inside-work-tree"]);

    if (inside.exitCode === 0) return Option.some("already inside a git repository");

    const failed = yield* Effect.findFirst(GIT_STEPS, ({ args }) =>
      Effect.map(git(args), ({ exitCode }) => exitCode !== 0),
    );

    return Option.map(failed, ({ failure }) => failure);
  },
  Effect.catchTag("CreateCommandUnavailableError", () => Effect.succeedSome("git isn't installed")),
);
