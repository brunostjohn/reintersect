import { Array, Console, Effect, Schema } from "effect";
import { generateStoriesCorpus } from "#evals/stories/corpus/generator";
import { corpusSummary, validateStoriesCorpus } from "#evals/stories/corpus/validate";
import { runLeaksLens } from "#evals/stories/leaks/lens";
import { buildLensStories } from "#evals/stories/leaks/lensBuild";
import { failOnLeaks } from "#evals/stories/leaks/scan";

export class StoriesCorpusInvalidError extends Schema.TaggedError<StoriesCorpusInvalidError>()(
  "StoriesCorpusInvalidError",
  { issues: Schema.Array(Schema.String), message: Schema.String },
) {}

export class StoriesLensIncompleteError extends Schema.TaggedError<StoriesLensIncompleteError>()(
  "StoriesLensIncompleteError",
  {
    seed: Schema.Number,
    missingFromCores: Schema.Array(Schema.String),
    undelivered: Schema.Array(Schema.String),
    message: Schema.String,
  },
) {}

export class StoriesEvalArgsError extends Schema.TaggedError<StoriesEvalArgsError>()(
  "StoriesEvalArgsError",
  { message: Schema.String },
) {}

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

export const validateCorpora = Effect.fn("evals.stories.validate")(function* (
  seeds: Array.NonEmptyReadonlyArray<number>,
) {
  const reports = Array.map(seeds, (seed) => {
    const corpus = generateStoriesCorpus({ seed });

    return { ...corpusSummary(corpus), issues: validateStoriesCorpus(corpus) };
  });
  const issues = Array.flatMap(reports, ({ seed, issues: found }) =>
    Array.map(found, (issue) => `seed ${seed}: ${issue}`),
  );

  yield* printJson({ mode: "validate", modelCalls: 0, reports });

  if (Array.isNonEmptyReadonlyArray(issues)) {
    return yield* new StoriesCorpusInvalidError({
      issues,
      message: `${issues.length} corpus issue(s)`,
    });
  }

  return reports;
});

export const leaksLens = Effect.fn("evals.stories.leaksLens")(function* (
  seeds: Array.NonEmptyReadonlyArray<number>,
) {
  const results = yield* Effect.forEach(seeds, (seed) =>
    Effect.gen(function* () {
      const corpus = generateStoriesCorpus({ seed });
      const stories = yield* buildLensStories(corpus);
      const result = yield* runLeaksLens(corpus, stories);

      yield* Effect.when(
        Effect.fail(
          new StoriesLensIncompleteError({
            seed,
            missingFromCores: result.missingFromCores,
            undelivered: result.undelivered,
            message: "The lens did not carry every canary to the readers who pass its gate",
          }),
        ),
        () => result.missingFromCores.length > 0 || result.undelivered.length > 0,
      );

      return { seed, ...result };
    }),
  );

  yield* printJson({
    mode: "leaks lens",
    modelCalls: 0,
    results: Array.map(results, ({ hits, ...rest }) => ({ ...rest, hits: hits.length })),
  });

  return yield* failOnLeaks(Array.flatMap(results, ({ hits }) => hits));
});
