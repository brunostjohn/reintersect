import type { CommandLine, CreateFlags, ProjectPlan } from "./types";
import { Effect } from "effect";
import { projectCommands } from "#templates/commands";
import { CreateOutput, Prompter } from "#ui/output";
import { reintersectCommand, runScriptCommand } from "./packageManager";
import { ProcessRunner } from "./runner";

export interface OfferOptions {
  readonly plan: ProjectPlan;
  readonly flags: CreateFlags;
  readonly interactive: boolean;
  readonly installed: boolean;
}

export const offerLoginAndDev = Effect.fn("create.offerLoginAndDev")(function* (
  options: OfferOptions,
) {
  const prompter = yield* Prompter;
  const output = yield* CreateOutput;
  const runner = yield* ProcessRunner;

  const { flags, installed, interactive, plan } = options;
  const commands = projectCommands(plan.packageManager.name);
  const offer = (flag: boolean, message: string) =>
    flag || !interactive ? Effect.succeed(flag) : prompter.confirm({ message, initial: true });
  const run = (line: CommandLine) =>
    runner.run({ ...line, cwd: plan.directory, output: "inherit" });

  if (!installed) {
    const requested = flags.login || flags.dev;

    return yield* Effect.when(
      output.note(
        `Install the dependencies first, then run ${commands.login} and ${commands.dev}.`,
      ),
      () => requested,
    ).pipe(Effect.asVoid);
  }

  const login = yield* offer(flags.login, "Sign in to Reintersect now?");
  const signedIn = login
    ? (yield* run(reintersectCommand(plan.packageManager.name, ["login"]))).exitCode === 0
    : true;

  if (!signedIn) {
    return yield* output.note(`Sign-in didn't finish. Run ${commands.login} when you're ready.`);
  }

  const dev = yield* offer(flags.dev, "Start the dev server now?");

  yield* Effect.when(run(runScriptCommand(plan.packageManager.name, "dev")), () => dev).pipe(
    Effect.asVoid,
  );
});
