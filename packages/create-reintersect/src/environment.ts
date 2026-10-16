import { argv, platform, stdin, stdout } from "node:process";
import { Path } from "@effect/platform";
import { Config, Context, Effect, Layer, Option } from "effect";

export interface CreateEnvironmentShape {
  readonly argv: ReadonlyArray<string>;
  readonly cwd: string;
  readonly interactive: boolean;
  readonly windows: boolean;
  readonly userAgent: Option.Option<string>;
}

export class CreateEnvironment extends Context.Tag("create-reintersect/CreateEnvironment")<
  CreateEnvironment,
  CreateEnvironmentShape
>() {}

const FALSE_VALUES = ["", "0", "false"];

export const CreateEnvironmentLive = Layer.effect(
  CreateEnvironment,
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const ci = yield* Config.string("CI").pipe(
      Config.option,
      Config.map(Option.exists((value) => !FALSE_VALUES.includes(value.toLowerCase()))),
    );
    const userAgent = yield* Config.string("npm_config_user_agent").pipe(Config.option);
    const terminal = yield* Effect.sync(() => stdin.isTTY === true && stdout.isTTY === true);

    return {
      argv,
      cwd: path.resolve("."),
      interactive: terminal && !ci,
      windows: platform === "win32",
      userAgent,
    };
  }).pipe(Effect.orDie),
);
