import type { CreateFlags, NextSteps, ProjectPlan } from "./types";
import { Path } from "@effect/platform";
import { Effect, Option } from "effect";
import { projectCommands } from "#templates/commands";
import { generateProject } from "#templates/index";
import { CreateOutput, Prompter } from "#ui/output";
import { CREATE_REINTERSECT_VERSION, SDK_VERSION } from "./buildInfo";
import { CreateEnvironment } from "./environment";
import { offerLoginAndDev } from "./offers";
import { detectPackageManager } from "./packageManager";
import { resolveAnswers } from "./resolve";
import { initGit, installDependencies, writeProject } from "./steps";

const QUOTED = /[\s"'$`\\]/u;

const shellPath = (relative: string) =>
  QUOTED.test(relative) ? JSON.stringify(relative) : relative;

const nextStepsOf = (plan: ProjectPlan, options: { relative: string; installed: boolean }) => {
  const commands = projectCommands(plan.packageManager.name);

  return {
    directory: options.relative === "" ? "this folder" : options.relative,
    commands: [
      ...(options.relative === "" ? [] : [`cd ${shellPath(options.relative)}`]),
      ...(options.installed ? [] : [commands.install]),
      commands.login,
      commands.dev,
    ],
    notes: [
      "README.md explains how to deploy from GitHub.",
      "AGENTS.md and the reintersect-app skill teach coding agents the SDK.",
    ],
  } satisfies NextSteps;
};

export const create = Effect.fn("create")(function* (flags: CreateFlags) {
  const environment = yield* CreateEnvironment;
  const output = yield* CreateOutput;
  const prompter = yield* Prompter;
  const path = yield* Path.Path;

  yield* output.intro(CREATE_REINTERSECT_VERSION);

  const interactive = environment.interactive && !flags.yes;
  const answers = yield* resolveAnswers({
    flags,
    interactive,
    cwd: environment.cwd,
    detected: detectPackageManager(environment.userAgent),
  }).pipe((resolve) => (interactive ? prompter.session(resolve) : resolve));
  const plan: ProjectPlan = { ...answers, sdkVersion: SDK_VERSION };
  const installed = !flags.noInstall;
  const tasks = [
    { id: "files", label: "Write your app", running: "Writing your app", done: "Wrote your app" },
    {
      id: "install",
      label: `Install dependencies with ${plan.packageManager.name}`,
      running: `Installing dependencies with ${plan.packageManager.name}`,
      done: `Installed dependencies with ${plan.packageManager.name}`,
    },
    {
      id: "git",
      label: "Create a git repository",
      running: "Creating a git repository",
      done: "Created a git repository",
    },
  ];

  yield* output.tasks(tasks, (controls) =>
    Effect.gen(function* () {
      yield* controls.run("files", writeProject(plan.directory, generateProject(plan)));
      yield* Effect.if(installed, {
        onTrue: () =>
          controls.run(
            "install",
            installDependencies(plan, environment.interactive ? "capture" : "inherit"),
          ),
        onFalse: () => controls.skip("install", "skipped with --no-install"),
      });

      const skippedGit = yield* Effect.if(flags.noGit, {
        onTrue: () => Effect.succeedSome("skipped with --no-git"),
        onFalse: () => controls.run("git", initGit(plan.directory)),
      });

      yield* Option.match(skippedGit, {
        onNone: () => Effect.void,
        onSome: (reason) => controls.skip("git", reason),
      });
    }),
  );

  yield* output.nextSteps(
    nextStepsOf(plan, { relative: path.relative(environment.cwd, plan.directory), installed }),
  );
  yield* offerLoginAndDev({ plan, flags, interactive, installed });
});
