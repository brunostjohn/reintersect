import { Args, Command, Options } from "@effect/cli";
import { commandShapeOf, shapesOf } from "@reintersect/sdk/internal/cli-kit";
import { SCHEMA_LIBRARIES, TEMPLATES } from "./choices";
import { create } from "./create";
import { PACKAGE_MANAGERS } from "./packageManager";

export const CLI_NAME = "create-reintersect";

export const createCommand = Command.make(
  CLI_NAME,
  {
    directory: Args.text({ name: "directory" }).pipe(Args.optional),
    template: Options.choice("template", TEMPLATES).pipe(Options.withAlias("t"), Options.optional),
    schema: Options.choice("schema", SCHEMA_LIBRARIES).pipe(Options.optional),
    packageManager: Options.choice("pm", PACKAGE_MANAGERS).pipe(Options.optional),
    yes: Options.boolean("yes").pipe(Options.withAlias("y")),
    noInstall: Options.boolean("no-install"),
    noGit: Options.boolean("no-git"),
    login: Options.boolean("login"),
    dev: Options.boolean("dev"),
  },
  create,
);

export const CREATE_SHAPE = commandShapeOf(createCommand.descriptor);

export const CREATE_SHAPES = shapesOf([CREATE_SHAPE]);
