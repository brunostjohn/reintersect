import { Console, Effect, Option } from "effect";
import { AppBuilderEvalError } from "#evals/appBuilder/types";
import { validateAppBuilderCorpus } from "#evals/appBuilder/validate";

export const APP_BUILDER_EVAL_USAGE = "app-builder: validate <directory>";

export const appBuilderCommandWithoutModel = (command: string, paths: readonly string[]) => {
  const [directory] = paths;

  if (command !== "validate" || directory === undefined) return Option.none();

  return Option.some(
    validateAppBuilderCorpus(directory).pipe(
      Effect.tap((report) => Console.log(JSON.stringify(report, null, 2))),
      Effect.flatMap(({ problems }) =>
        problems.length === 0
          ? Effect.void
          : Effect.fail(
              new AppBuilderEvalError({ message: `${problems.length} fixture checks failed` }),
            ),
      ),
    ),
  );
};
