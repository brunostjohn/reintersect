import type { CreateFailure } from "./errors";
import { Array, Match, pipe } from "effect";

const OUTPUT_TAIL_LINES = 20;

const tailOf = (output: string) =>
  pipe(output.trimEnd().split("\n"), Array.takeRight(OUTPUT_TAIL_LINES), Array.join("\n"));

export const CANCELLED_EXIT_CODE = 130;

export const describeFailure = (failure: CreateFailure) =>
  Match.value(failure).pipe(
    Match.tagsExhaustive({
      CreateNameInvalidError: ({ projectName, reason }) =>
        `"${projectName}" can't be an app name. ${reason}`,
      CreateDirectoryNotEmptyError: ({ directory }) =>
        `${directory} isn't empty. Pick a new folder or empty this one first.`,
      CreateSchemaNotApplicableError: ({ schema }) =>
        `The effect template uses Effect Schema, so --schema ${schema} doesn't apply. Drop --schema.`,
      CreatePromptCancelledError: () => "Cancelled.",
      CreateWriteFailedError: ({ path, detail }) =>
        `Couldn't write ${path}. Check that you can write to that folder.\n${detail}`,
      CreateCommandUnavailableError: ({ command }) =>
        `${command} isn't installed or isn't on your PATH.`,
      CreateCommandFailedError: ({ command, exitCode, output }) =>
        Array.join(
          Array.filter(
            [
              tailOf(output),
              `${command} failed with exit code ${exitCode}. Fix the problem above, then run ${command} in your app's folder.`,
            ],
            (line) => line !== "",
          ),
          "\n\n",
        ),
    }),
  );

export const exitCodeOf = (failure: CreateFailure) =>
  failure._tag === "CreatePromptCancelledError" ? CANCELLED_EXIT_CODE : 1;
