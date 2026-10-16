import type { CliOutputShape, OutputMode } from "./types";
import { Context, Effect, Layer, Match } from "effect";
import { CliEnvironment } from "#cli/environment";
import { NodePlatform } from "#cli/nodePlatform";
import { inkOutput } from "./inkOutput";
import { jsonOutput } from "./jsonOutput";
import { COLOR_PALETTE, type Palette, paletteFor } from "./palette";
import { plainOutput } from "./plainOutput";

export class CliOutput extends Context.Tag("@reintersect/sdk/cli/CliOutput")<
  CliOutput,
  CliOutputShape
>() {}

interface OutputModeOptions {
  readonly json: boolean;
  readonly interactive: boolean;
}

const JSON_FLAG = "--json";

export const resolveOutputMode = ({ json, interactive }: OutputModeOptions): OutputMode => {
  if (json) return "json";

  return interactive ? "ink" : "plain";
};

export const outputFor = (mode: OutputMode, palette: Palette = COLOR_PALETTE) =>
  Match.value(mode).pipe(
    Match.when("ink", () => inkOutput(palette)),
    Match.when("plain", () => plainOutput),
    Match.when("json", () => jsonOutput),
    Match.exhaustive,
  );

export const CliOutputLive = Layer.effect(
  CliOutput,
  Effect.gen(function* () {
    const platform = yield* NodePlatform;
    const environment = yield* CliEnvironment;

    return outputFor(
      resolveOutputMode({
        json: platform.argv.includes(JSON_FLAG),
        interactive: platform.stdoutIsTTY && !environment.ci,
      }),
      paletteFor(environment.noColor),
    );
  }),
);

export const withAppOutputOnStderr = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const output = yield* CliOutput;
    const platform = yield* NodePlatform;

    return yield* Effect.if(output.mode === "json", {
      onTrue: () => Effect.scoped(Effect.zipRight(platform.redirectStdout, effect)),
      onFalse: () => effect,
    });
  });
