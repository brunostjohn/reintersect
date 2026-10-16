import { Array, Effect } from "effect";
import { AppBuilderEvalCase } from "#evals/appBuilder/types";
import { readJsonFixture, readNumberedFixtures } from "#evals/corpus";

const readAppBuilderFixture = (path: string, name: string) =>
  readJsonFixture(path, AppBuilderEvalCase).pipe(
    Effect.map((evalCase) => ({ name: name.replace(/\.json$/u, ""), evalCase })),
  );

export const readAppBuilderFixtures = (directory: string) =>
  readNumberedFixtures(directory, readAppBuilderFixture).pipe(
    Effect.map((entries) => Array.map(entries, ({ value }) => value)),
  );
