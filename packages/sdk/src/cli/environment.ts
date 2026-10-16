import { Path } from "@effect/platform";
import { Config, Context, Effect, Layer, Option, type Redacted } from "effect";
import { NoColorConfig } from "#cli/help/style";

export interface CliEnvironmentShape {
  readonly cwd: string;
  readonly configHome: string;
  readonly baseUrl: Option.Option<string>;
  readonly apiKey: Option.Option<Redacted.Redacted<string>>;
  readonly appId: Option.Option<string>;
  readonly runtimeRoot: Option.Option<string>;
  readonly ci: boolean;
  readonly noColor: boolean;
}

export class CliEnvironment extends Context.Tag("@reintersect/sdk/cli/CliEnvironment")<
  CliEnvironment,
  CliEnvironmentShape
>() {}

const nonEmpty = (name: string) =>
  Config.string(name).pipe(
    Config.validate({ message: `${name} is empty`, validation: (value) => value.trim() !== "" }),
    Config.option,
  );

export const CliEnvironmentLive = Layer.effect(
  CliEnvironment,
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const home = yield* Config.string("HOME").pipe(
      Config.orElse(() => Config.string("USERPROFILE")),
      Config.withDefault(path.resolve(".")),
    );
    const xdgConfigHome = yield* nonEmpty("XDG_CONFIG_HOME");

    return {
      cwd: path.resolve("."),
      configHome: Option.getOrElse(xdgConfigHome, () => path.join(home, ".config")),
      baseUrl: yield* nonEmpty("REINTERSECT_BASE_URL"),
      apiKey: yield* Config.redacted("REINTERSECT_API_KEY").pipe(Config.option),
      appId: yield* nonEmpty("REINTERSECT_APP_ID"),
      runtimeRoot: yield* nonEmpty("REINTERSECT_RUNTIME_ROOT"),
      ci: yield* nonEmpty("CI").pipe(
        Config.map(Option.exists((value) => !["0", "false"].includes(value.toLowerCase()))),
      ),
      noColor: yield* NoColorConfig,
    };
  }),
);
