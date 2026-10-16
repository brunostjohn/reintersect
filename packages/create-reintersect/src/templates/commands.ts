import type { PackageManager } from "#types";
import { commandText, installCommand, reintersectCommand, runScriptCommand } from "#packageManager";

export interface ProjectCommands {
  readonly install: string;
  readonly login: string;
  readonly envSet: string;
  readonly dev: string;
  readonly test: string;
  readonly typecheck: string;
  readonly check: string;
  readonly deploy: string;
  readonly sandboxCheck: string;
  readonly sandboxBuild: string;
  readonly sandboxDeploy: string;
}

export const projectCommands = (packageManager: PackageManager): ProjectCommands => {
  const run = (script: string) => commandText(runScriptCommand(packageManager, script));
  const cli = (args: ReadonlyArray<string>) =>
    commandText(reintersectCommand(packageManager, args));

  return {
    install: commandText(installCommand(packageManager)),
    login: cli(["login"]),
    envSet: cli(["env", "set"]),
    dev: run("dev"),
    test: run("test"),
    typecheck: run("typecheck"),
    check: run("check"),
    deploy: run("deploy"),
    sandboxCheck: cli(["check", "--json"]),
    sandboxBuild: cli(["build"]),
    sandboxDeploy: cli(["deploy", "--preview", "--json"]),
  };
};
