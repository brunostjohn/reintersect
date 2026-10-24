import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { AssignRunOptions, CorpusSelection } from "#evals/structuring/types";
import { modelText } from "@reintersect/chat-structuring/contract";
import { CORPUS, CORPUS_VERSION } from "@reintersect/chat-structuring/corpus";
import {
  buildIdf,
  DEFAULT_SCORER_THRESHOLDS,
  DEFAULT_SCORER_WEIGHTS,
  scaleWeights,
  tokenize,
} from "@reintersect/chat-structuring/scorer";
import { scriptMessages } from "@reintersect/chat-structuring/script";
import {
  cascadePlacer,
  tfidfFactory,
  tfidfRetriever,
} from "@reintersect/chat-structuring/simulate";
import { Array, Effect, Option, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { INTERLEAVE_VERSION, interleaveCorpus } from "#evals/structuring/assign/interleave";
import { applyOverrides } from "#evals/structuring/assign/overrides";
import { IRC_CACHE_DIRECTORY, loadIrcScripts } from "#evals/structuring/irc/cache";
import { IRC_COMMIT } from "#evals/structuring/irc/manifest";
import { TuneArtifactSchema } from "#evals/structuring/types";

export const loadCorpus = Effect.fn("evals.structuring.loadCorpus")(function* ({
  corpus,
  split,
}: CorpusSelection) {
  if (corpus === "fixtures") {
    return { scripts: CORPUS, version: CORPUS_VERSION };
  }
  if (corpus === "interleave") {
    return { scripts: interleaveCorpus(), version: INTERLEAVE_VERSION };
  }

  const scripts = yield* loadIrcScripts(IRC_CACHE_DIRECTORY, split);

  return { scripts, version: `irc-${split}@${IRC_COMMIT.slice(0, 12)}` };
});

export const corpusIdf = (scripts: ReadonlyArray<ChatScript>) =>
  buildIdf(
    Array.flatMap(scripts, (script) =>
      Array.map(scriptMessages(script), (message) =>
        tokenize(modelText(message), message.references),
      ),
    ),
  );

export const offlineModels = (scripts: ReadonlyArray<ChatScript>) => {
  const idf = corpusIdf(scripts);

  return { similarity: tfidfFactory(idf), retrieve: tfidfRetriever(idf) };
};

const handSet = (source: string) => ({
  source,
  weights: DEFAULT_SCORER_WEIGHTS,
  thresholds: DEFAULT_SCORER_THRESHOLDS,
});

const tunedScorer = (weights: Option.Option<string>) =>
  Option.match(weights, {
    onNone: () => Effect.succeed(handSet("hand-set")),
    onSome: (path) =>
      Effect.map(readJsonFixture(path, TuneArtifactSchema), ({ best }) =>
        best === null
          ? handSet(`${path} (no feasible setting, hand-set)`)
          : {
              source: path,
              weights: applyOverrides(
                scaleWeights(DEFAULT_SCORER_WEIGHTS, best.setting),
                best.overrides,
              ),
              thresholds: best.thresholds,
            },
      ),
  });

export class UnknownScriptsError extends Schema.TaggedError<UnknownScriptsError>()(
  "UnknownScriptsError",
  { corpus: Schema.String, scripts: Schema.Array(Schema.String) },
) {}

export type AssignCorpusOptions = Pick<AssignRunOptions, "corpus" | "split" | "weights"> &
  Partial<Pick<AssignRunOptions, "scripts">>;

export const loadAssignCorpus = Effect.fn("evals.structuring.loadAssignCorpus")(function* (
  options: AssignCorpusOptions,
) {
  const { scripts, version } = yield* loadCorpus(options);
  const scorer = yield* tunedScorer(options.weights);
  const { similarity, retrieve } = offlineModels(scripts);
  const selected = options.scripts ?? [];
  const unknown = Array.filter(
    selected,
    (id) => !Array.some(scripts, (script) => script.id === id),
  );

  if (Array.isNonEmptyReadonlyArray(unknown)) {
    return yield* new UnknownScriptsError({ corpus: options.corpus, scripts: unknown });
  }

  return {
    scripts: Array.isNonEmptyReadonlyArray(selected)
      ? Array.filter(scripts, ({ id }) => Array.contains(selected, id))
      : scripts,
    version,
    scorer,
    retrieve,
    tiers: cascadePlacer({
      similarity,
      weights: scorer.weights,
      thresholds: scorer.thresholds,
    }),
  };
});

export type AssignCorpus = Effect.Effect.Success<ReturnType<typeof loadAssignCorpus>>;
