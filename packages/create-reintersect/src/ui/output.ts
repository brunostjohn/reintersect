import type { CreateOutputShape, PrompterShape } from "./types";
import { NoColorConfig, paletteFor } from "@reintersect/sdk/internal/cli-kit";
import { Context, Effect, Layer } from "effect";
import { CreateEnvironment } from "#environment";
import { inkOutput, inkPrompter } from "./inkOutput";
import { plainOutput } from "./plainOutput";

export class CreateOutput extends Context.Tag("create-reintersect/CreateOutput")<
  CreateOutput,
  CreateOutputShape
>() {}

export class Prompter extends Context.Tag("create-reintersect/Prompter")<
  Prompter,
  PrompterShape
>() {}

export const CreateOutputLive = Layer.effect(
  CreateOutput,
  Effect.gen(function* () {
    const { interactive } = yield* CreateEnvironment;

    const palette = paletteFor(yield* NoColorConfig);

    return interactive ? inkOutput(palette) : plainOutput;
  }).pipe(Effect.orDie),
);

export const PrompterLive = Layer.effect(
  Prompter,
  Effect.map(NoColorConfig, (noColor) => inkPrompter(paletteFor(noColor))).pipe(Effect.orDie),
);
