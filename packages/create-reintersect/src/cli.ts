import { Command, ValidationError } from "@effect/cli";
import {
  describeProblem,
  helpStyleFor,
  NoColorConfig,
  parseCommandLine,
  usageHint,
} from "@reintersect/sdk/internal/cli-kit";
import { Array, Console, Effect, Layer, Match } from "effect";
import { CreateOutput, CreateOutputLive, PrompterLive } from "#ui/output";
import { CREATE_REINTERSECT_VERSION } from "./buildInfo";
import { CLI_NAME, CREATE_SHAPE, CREATE_SHAPES, createCommand } from "./command";
import { CreateEnvironment, CreateEnvironmentLive } from "./environment";
import { describeFailure, exitCodeOf } from "./failures";
import { launcherFor, namingFor, renderHelp } from "./help";
import { detectPackageManager } from "./packageManager";
import { ProcessRunnerLive } from "./runner";

export const CreateLive = Layer.mergeAll(CreateOutputLive, PrompterLive, ProcessRunnerLive).pipe(
  Layer.provideMerge(CreateEnvironmentLive),
);

export const runCreate = Effect.gen(function* () {
  const environment = yield* CreateEnvironment;
  const output = yield* CreateOutput;

  const noColor = yield* NoColorConfig.pipe(Effect.orDie);
  const style = helpStyleFor(environment.interactive && !noColor);
  const launcher = launcherFor(detectPackageManager(environment.userAgent).name);
  const naming = namingFor(launcher);

  return yield* Match.value(parseCommandLine(CREATE_SHAPES, Array.drop(environment.argv, 2))).pipe(
    Match.tagsExhaustive({
      Help: () =>
        Console.log(renderHelp({ shape: CREATE_SHAPE, launcher, style })).pipe(Effect.as(0)),
      Invalid: ({ problem }) => output.failure(describeProblem(problem, naming)).pipe(Effect.as(1)),
      Run: () =>
        Command.run(createCommand, { name: CLI_NAME, version: CREATE_REINTERSECT_VERSION })(
          environment.argv,
        ).pipe(
          Effect.as(0),
          Effect.catchAll((failure) =>
            ValidationError.isValidationError(failure)
              ? Console.error(style.dim(usageHint(naming, []))).pipe(Effect.as(1))
              : output.failure(describeFailure(failure)).pipe(Effect.as(exitCodeOf(failure))),
          ),
        ),
    }),
  );
});
