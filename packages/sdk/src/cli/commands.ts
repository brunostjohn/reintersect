import { Args, Command, Options } from "@effect/cli";
import { Effect } from "effect";
import { commandShapes } from "#cli/help/usage";
import { reportFindings } from "#cli/ui/reportFindings";
import { logout, whoami } from "./account";
import { build } from "./build";
import { check } from "./check";
import { deploy } from "./deploy";
import { dev } from "./dev";
import { envList, envRemove, envSet } from "./env";
import { login } from "./login";
import { logs } from "./logs";

const entry = Options.file("entry").pipe(Options.optional);

const app = Options.text("app").pipe(Options.optional);

const json = Options.boolean("json");

const preview = Options.boolean("preview");

const envKey = Args.text({ name: "KEY" });

const envTarget = (isPreview: boolean) => (isPreview ? "preview" : "production");

const loginCommand = Command.make("login", {}, () => login);

const logoutCommand = Command.make("logout", {}, () => logout);

const whoamiCommand = Command.make("whoami", { json }, () => whoami);

const devCommand = Command.make(
  "dev",
  { entry, port: Options.integer("port").pipe(Options.optional) },
  dev,
);

const buildCommand = Command.make(
  "build",
  {
    target: Options.choice("target", ["workerd", "node"]).pipe(
      Options.withDefault("workerd" as const),
    ),
    entry,
    json,
  },
  build,
);

const deployCommand = Command.make("deploy", { app, preview, entry, json }, deploy);

const envCommand = Command.make("env").pipe(
  Command.withSubcommands([
    Command.make(
      "ls",
      {
        app,
        target: Options.choice("target", ["preview", "production"]).pipe(Options.optional),
        json,
      },
      envList,
    ),
    Command.make(
      "set",
      { key: envKey, app, preview, plain: Options.boolean("plain") },
      ({ app: appId, preview: isPreview, key, plain }) =>
        envSet({ app: appId, key, plain, target: envTarget(isPreview) }),
    ),
    Command.make("rm", { key: envKey, app, preview }, ({ app: appId, preview: isPreview, key }) =>
      envRemove({ app: appId, key, target: envTarget(isPreview) }),
    ),
  ]),
);

const logsCommand = Command.make(
  "logs",
  {
    app,
    follow: Options.boolean("follow").pipe(Options.withAlias("f")),
    limit: Options.integer("limit").pipe(Options.optional),
    json,
  },
  logs,
);

const checkCommand = Command.make("check", { app, entry, json }, ({ app: appId, entry: file }) =>
  check({ entry: file, app: appId }).pipe(Effect.flatMap(reportFindings)),
);

export const reintersectCommand = Command.make("reintersect").pipe(
  Command.withSubcommands([
    loginCommand,
    logoutCommand,
    whoamiCommand,
    devCommand,
    buildCommand,
    deployCommand,
    envCommand,
    logsCommand,
    checkCommand,
  ]),
);

export const COMMAND_SHAPES = commandShapes({
  root: reintersectCommand.descriptor,
  groups: { env: envCommand.descriptor },
});
