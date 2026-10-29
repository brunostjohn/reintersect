import type { StoryRunHeader, StoryRunIdentity } from "#evals/stories/runs/types";
import { Array, Console, Effect, Equivalence, Option, Order, pipe, Record, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { STORY_SELECTION_MARGIN_POINTS } from "#evals/stories/runs/stages";
import { StoryRunHeaderSchema, StoryRunJudgeSchema } from "#evals/stories/runs/types";

export interface LoadedStoryRun {
  readonly path: string;
  readonly header: StoryRunHeader;
}

const sameNumbers = Array.getEquivalence(Equivalence.number);

const sameJudge = Schema.equivalence(Schema.NullOr(StoryRunJudgeSchema));

const identityDifferences = (left: StoryRunIdentity, right: StoryRunIdentity) =>
  Array.filterMap(
    [
      ["corpus version", left.corpusVersion === right.corpusVersion],
      ["seeds", sameNumbers(left.seeds, right.seeds)],
      ["runs", left.runs === right.runs],
      ["prompt version", left.promptVersion === right.promptVersion],
      ["harness version", left.harnessVersion === right.harnessVersion],
      ["judge", sameJudge(left.judge, right.judge)],
      ["embedding model", left.embeddingModel === right.embeddingModel],
      ["mode", left.mode === right.mode],
    ] as const,
    ([name, same]) => Option.liftPredicate(name, () => !same),
  );

const passesGates = ({ header }: LoadedStoryRun) =>
  header.identity.mode === "live" && Array.every(header.gates, ({ passed }) => passed);

const bySpeed = Order.combine(
  Order.mapInput(
    Order.number,
    ({ header }: LoadedStoryRun) => header.summary.latencyP50Ms ?? Number.POSITIVE_INFINITY,
  ),
  Order.combine(
    Order.mapInput(
      Order.number,
      ({ header }: LoadedStoryRun) => header.summary.costUsd ?? Number.POSITIVE_INFINITY,
    ),
    Order.mapInput(Order.string, ({ header }: LoadedStoryRun) => header.identity.model),
  ),
);

export const selectBakeOffWinner = (runs: ReadonlyArray<LoadedStoryRun>) => {
  const scored = Array.filterMap(runs, (run) =>
    Option.map(
      Option.filter(Option.fromNullable(run.header.summary.primary), () => passesGates(run)),
      (primary) => ({ run, primary }),
    ),
  );
  const best = Option.map(Option.liftPredicate(scored, Array.isNonEmptyReadonlyArray), (present) =>
    Math.max(...Array.map(present, ({ primary }) => primary)),
  );

  return Option.flatMap(best, (bar) =>
    pipe(
      Array.filterMap(scored, ({ run, primary }) =>
        Option.liftPredicate(run, () => primary >= bar - STORY_SELECTION_MARGIN_POINTS),
      ),
      Array.sort(bySpeed),
      Array.head,
      Option.map((winner) => ({ winner, best: bar })),
    ),
  );
};

const formatMetric = (value: number | null) => {
  if (value === null) return "n/a";

  return Number.isInteger(value) ? String(value) : value.toFixed(3);
};

const groupKey = ({ header }: LoadedStoryRun) =>
  `${header.identity.suite}/${header.identity.stage}`;

const renderGroup = (runs: Array.NonEmptyReadonlyArray<LoadedStoryRun>) => {
  const [reference] = runs;
  const differences = Array.dedupe(
    Array.flatMap(Array.drop(runs, 1), ({ header }) =>
      identityDifferences(reference.header.identity, header.identity),
    ),
  );
  const metricNames = Array.dedupe(
    Array.flatMap(runs, ({ header }) => Record.keys(header.summary.metrics)),
  );
  const selection = selectBakeOffWinner(runs);

  return [
    "",
    `${groupKey(reference)}: ${runs.length} run(s)`,
    ...Array.map(
      Option.toArray(Option.liftPredicate(differences, Array.isNonEmptyReadonlyArray)),
      (names) =>
        `warning: the runs differ in ${Array.join(names, ", ")}; compare them as separate configurations`,
    ),
    ...Array.map(runs, ({ path, header }) =>
      Array.join(
        [
          `  ${header.identity.provider} ${header.identity.model} (${header.identity.reasoning}, ${header.identity.mode})`,
          `${header.summary.primaryLabel} ${formatMetric(header.summary.primary)}`,
          `p50 ${formatMetric(header.summary.latencyP50Ms)} ms`,
          `cost ${formatMetric(header.summary.costUsd)}`,
          `gates ${Array.every(header.gates, ({ passed }) => passed) ? "pass" : "FAIL"}`,
          path,
        ],
        " | ",
      ),
    ),
    ...Array.map(
      metricNames,
      (metric) =>
        `    ${metric}: ${Array.join(
          Array.map(runs, ({ header }) => formatMetric(header.summary.metrics[metric] ?? null)),
          " | ",
        )}`,
    ),
    Option.match(selection, {
      onNone: () => "  winner: none (no live run passes every gate)",
      onSome: ({ winner, best }) =>
        `  winner: ${winner.header.identity.model}, the fastest live run within ${STORY_SELECTION_MARGIN_POINTS} points of the best (${formatMetric(best)}) that passes every gate`,
    }),
  ];
};

export const renderStoryComparison = (runs: ReadonlyArray<LoadedStoryRun>) =>
  Array.join(
    [
      "stories compare (model-free; reads artifacts only)",
      ...Array.flatMap(Record.values(Array.groupBy(runs, groupKey)), renderGroup),
    ],
    "\n",
  );

export const compareStoryRuns = Effect.fn("evals.stories.compare")(function* (
  paths: Array.NonEmptyReadonlyArray<string>,
) {
  const runs = yield* Effect.forEach(paths, (path) =>
    Effect.map(readJsonFixture(path, StoryRunHeaderSchema), (header) => ({ path, header })),
  );

  yield* Console.log(renderStoryComparison(runs));

  return Array.map(Record.values(Array.groupBy(runs, groupKey)), selectBakeOffWinner);
});
