import type { ScoreGroup } from "#evals/structuring/assign/mlScorer";
import type { BackfillCompareOptions } from "#evals/structuring/backfill/types";
import { Array, Console, Effect, Option, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { renderColumns } from "#evals/slack/grouping/columns";
import { allGroup, ScoreReportSchema } from "#evals/structuring/assign/mlScorer";
import { BackfillRouteIdentitySchema } from "#evals/structuring/backfill/types";
import { BackfillUsageSchema } from "#evals/structuring/backfill/usage";

const PooledSchema = Schema.Struct({
  messages: Schema.Number,
  clustering: Schema.Struct({
    exactMatch: Schema.Struct({ f1: Schema.Number }),
    oneToOne: Schema.Number,
    variationOfInformation: Schema.Number,
    shenF: Schema.Number,
  }),
  smalltalk: Schema.Struct({ precision: Schema.Number, recall: Schema.Number }),
  accuracy: Schema.Struct({ arrival: Schema.Number, recheck: Schema.Number, final: Schema.Number }),
  unfiledRate: Schema.Number,
  escalationRate: Schema.Number,
  resumptionAccuracy: Schema.Number,
});

export const BackfillArtifactSchema = Schema.Struct({
  mode: Schema.Literal("structuring-assign-backfill"),
  identity: Schema.Struct({
    corpus: Schema.String,
    corpusVersion: Schema.String,
    scripts: Schema.Number,
    scriptIds: Schema.optional(Schema.Array(Schema.String)),
    promptVersion: Schema.String,
    route: BackfillRouteIdentitySchema,
    backfill: Schema.Struct({ batch: Schema.Number, streamWindow: Schema.Number }),
    concurrency: Schema.Number,
  }),
  metrics: Schema.Union(
    Schema.Struct({
      authority: Schema.Literal("ml-scorer"),
      uv: Schema.String,
      systems: Schema.Array(Schema.Struct({ system: Schema.String, report: ScoreReportSchema })),
    }),
    Schema.Struct({ authority: Schema.Literal("provisional"), reason: Schema.String }),
  ),
  provisional: Schema.Struct({ pooled: PooledSchema }),
  integrity: Schema.Struct({ violations: Schema.Number }),
  usage: BackfillUsageSchema,
  wallMs: Schema.Number,
});

export type BackfillArtifact = typeof BackfillArtifactSchema.Type;

interface MetricRow {
  readonly metric: string;
  readonly value: (artifact: BackfillArtifact) => Option.Option<number>;
  readonly digits: number;
}

const some =
  (pick: (artifact: BackfillArtifact) => number) =>
  (artifact: BackfillArtifact): Option.Option<number> =>
    Option.some(pick(artifact));

const finalGroup = ({ metrics }: BackfillArtifact) =>
  metrics.authority === "ml-scorer"
    ? Option.flatMap(
        Array.findFirst(metrics.systems, ({ system }) => system === "frontier:final"),
        ({ report }) => allGroup(report),
      )
    : Option.none<ScoreGroup>();

const mlFinal =
  (pick: (group: ScoreGroup) => number | null | undefined) => (artifact: BackfillArtifact) =>
    Option.flatMap(finalGroup(artifact), (group) => Option.fromNullable(pick(group)));

const QUALITY: ReadonlyArray<MetricRow> = [
  {
    metric: "acc final",
    value: some(({ provisional }) => provisional.pooled.accuracy.final),
    digits: 3,
  },
  {
    metric: "acc after place",
    value: some(({ provisional }) => provisional.pooled.accuracy.arrival),
    digits: 3,
  },
  {
    metric: "acc after recheck",
    value: some(({ provisional }) => provisional.pooled.accuracy.recheck),
    digits: 3,
  },
  {
    metric: "EM-F1",
    value: some(({ provisional }) => provisional.pooled.clustering.exactMatch.f1),
    digits: 1,
  },
  {
    metric: "Shen-F",
    value: some(({ provisional }) => provisional.pooled.clustering.shenF),
    digits: 1,
  },
  {
    metric: "1-1",
    value: some(({ provisional }) => provisional.pooled.clustering.oneToOne),
    digits: 1,
  },
  {
    metric: "VI",
    value: some(({ provisional }) => provisional.pooled.clustering.variationOfInformation),
    digits: 1,
  },
  {
    metric: "small talk P",
    value: some(({ provisional }) => provisional.pooled.smalltalk.precision),
    digits: 3,
  },
  {
    metric: "small talk R",
    value: some(({ provisional }) => provisional.pooled.smalltalk.recall),
    digits: 3,
  },
  {
    metric: "unfiled",
    value: some(({ provisional }) => provisional.pooled.unfiledRate),
    digits: 3,
  },
  {
    metric: "escalated",
    value: some(({ provisional }) => provisional.pooled.escalationRate),
    digits: 3,
  },
  {
    metric: "resume acc",
    value: some(({ provisional }) => provisional.pooled.resumptionAccuracy),
    digits: 3,
  },
  { metric: "ML exact-match F1", value: mlFinal((group) => group.exact?.f1), digits: 3 },
  { metric: "ML 1-1", value: mlFinal(({ oneToOne }) => oneToOne), digits: 3 },
  { metric: "ML VI", value: mlFinal(({ vi }) => vi), digits: 3 },
  { metric: "ML Shen-F", value: mlFinal(({ shen }) => shen), digits: 3 },
  { metric: "ML accuracy", value: mlFinal(({ accuracy }) => accuracy), digits: 3 },
  { metric: "ML resumption acc", value: mlFinal((group) => group.resumption?.accuracy), digits: 3 },
];

const RESOURCES: ReadonlyArray<MetricRow> = [
  { metric: "model calls", value: some(({ usage }) => usage.calls), digits: 0 },
  { metric: "place calls", value: some(({ usage }) => usage.place.calls), digits: 0 },
  { metric: "recheck calls", value: some(({ usage }) => usage.recheck.calls), digits: 0 },
  { metric: "rechecked messages", value: some(({ usage }) => usage.recheck.targets), digits: 0 },
  { metric: "repairs", value: some(({ usage }) => usage.repairs), digits: 0 },
  { metric: "unparseable answers", value: some(({ usage }) => usage.malformed), digits: 0 },
  { metric: "invalid answers", value: some(({ usage }) => usage.invalid), digits: 0 },
  { metric: "left unplaced", value: some(({ usage }) => usage.unplaced), digits: 0 },
  { metric: "failed calls", value: some(({ usage }) => usage.failed), digits: 0 },
  {
    metric: "earlier chat lines per place call",
    value: some(({ usage }) => usage.place.meanContextLines),
    digits: 1,
  },
  { metric: "cards per place call", value: some(({ usage }) => usage.place.meanCards), digits: 1 },
  { metric: "input tokens", value: some(({ usage }) => usage.tokens.input), digits: 0 },
  {
    metric: "cached input tokens",
    value: some(({ usage }) => usage.tokens.cachedInput),
    digits: 0,
  },
  { metric: "output tokens", value: some(({ usage }) => usage.tokens.output), digits: 0 },
  { metric: "reasoning tokens", value: some(({ usage }) => usage.tokens.reasoning), digits: 0 },
  { metric: "provider cost $", value: some(({ usage }) => usage.costUsd), digits: 4 },
  {
    metric: "place latency p50 ms",
    value: ({ usage }) => Option.fromNullable(usage.place.latency.p50Ms),
    digits: 0,
  },
  {
    metric: "place latency p90 ms",
    value: ({ usage }) => Option.fromNullable(usage.place.latency.p90Ms),
    digits: 0,
  },
  {
    metric: "recheck latency p50 ms",
    value: ({ usage }) => Option.fromNullable(usage.recheck.latency.p50Ms),
    digits: 0,
  },
  {
    metric: "recheck latency p90 ms",
    value: ({ usage }) => Option.fromNullable(usage.recheck.latency.p90Ms),
    digits: 0,
  },
  { metric: "wall s", value: some(({ wallMs }) => wallMs / 1000), digits: 1 },
];

const cell = (value: Option.Option<number>, digits: number) =>
  Option.match(value, { onNone: () => "-", onSome: (number) => number.toFixed(digits) });

const signed = (value: number, digits: number) => {
  const rounded = Number(value.toFixed(digits));

  if (rounded === 0) return (0).toFixed(digits);

  return rounded > 0 ? `+${rounded.toFixed(digits)}` : rounded.toFixed(digits);
};

const delta = (a: Option.Option<number>, b: Option.Option<number>, digits: number) =>
  Option.match(
    Option.zipWith(a, b, (left, right) => right - left),
    { onNone: () => "-", onSome: (value) => signed(value, digits) },
  );

const table = (rows: ReadonlyArray<MetricRow>, a: BackfillArtifact, b: BackfillArtifact) =>
  renderColumns([
    ["metric", "A", "B", "B - A"],
    ...Array.filterMap(rows, ({ metric, value, digits }) =>
      Option.liftPredicate(
        [metric, cell(value(a), digits), cell(value(b), digits), delta(value(a), value(b), digits)],
        () => Option.isSome(value(a)) || Option.isSome(value(b)),
      ),
    ),
  ]);

const describeRun = (path: string, { identity, metrics }: BackfillArtifact) =>
  `${path}: batch ${identity.backfill.batch}, stream window ${identity.backfill.streamWindow}, ${identity.route.kind} ${identity.route.provider} ${identity.route.model} (place ${identity.route.reasoning.place}, recheck ${identity.route.reasoning.recheck}), ${identity.corpus} ${identity.corpusVersion}, ${identity.scripts} scripts, prompt ${identity.promptVersion}, metrics ${metrics.authority}, concurrency ${identity.concurrency}`;

const sameScripts = (a: BackfillArtifact, b: BackfillArtifact) =>
  a.identity.scripts === b.identity.scripts &&
  Array.join(a.identity.scriptIds ?? [], ",") === Array.join(b.identity.scriptIds ?? [], ",");

const warnings = (a: BackfillArtifact, b: BackfillArtifact) => [
  ...(a.identity.corpus !== b.identity.corpus ||
  a.identity.corpusVersion !== b.identity.corpusVersion
    ? ["the corpora differ, so no delta is a like-for-like comparison"]
    : []),
  ...(sameScripts(a, b) ? [] : ["the script sets differ"]),
  ...(a.identity.promptVersion !== b.identity.promptVersion ? ["the prompt versions differ"] : []),
  ...(a.identity.route.kind !== b.identity.route.kind ||
  a.identity.route.model !== b.identity.route.model ||
  a.identity.route.reasoning.place !== b.identity.route.reasoning.place ||
  a.identity.route.reasoning.recheck !== b.identity.route.reasoning.recheck
    ? ["the routes differ"]
    : []),
  ...(a.metrics.authority !== b.metrics.authority
    ? ["one run has ML scorer metrics and the other doesn't"]
    : []),
  ...(a.identity.concurrency !== b.identity.concurrency
    ? ["the concurrency differs, so latency and wall time are not comparable"]
    : []),
  ...(a.identity.backfill.streamWindow !== b.identity.backfill.streamWindow
    ? [
        `the stream windows differ (${a.identity.backfill.streamWindow} against ${b.identity.backfill.streamWindow} lines)`,
      ]
    : []),
  ...(a.identity.backfill.batch === b.identity.backfill.batch &&
  a.identity.backfill.streamWindow === b.identity.backfill.streamWindow
    ? [
        `both runs used batch ${a.identity.backfill.batch} and stream window ${a.identity.backfill.streamWindow}`,
      ]
    : []),
];

export interface RenderComparisonOptions {
  readonly a: { readonly path: string; readonly artifact: BackfillArtifact };
  readonly b: { readonly path: string; readonly artifact: BackfillArtifact };
}

export const renderComparison = ({ a, b }: RenderComparisonOptions) => [
  "structuring assign backfill comparison",
  `A ${describeRun(a.path, a.artifact)}`,
  `B ${describeRun(b.path, b.artifact)}`,
  ...Array.map(warnings(a.artifact, b.artifact), (warning) => `warning: ${warning}`),
  "",
  "quality (in-repo metrics, then the ML scorer's frontier:final when it ran):",
  ...table(QUALITY, a.artifact, b.artifact),
  "",
  "calls, tokens, cost and latency:",
  ...table(RESOURCES, a.artifact, b.artifact),
  "",
  "One run each: accuracy deltas inside about a point are run-to-run noise (C3 against C3b in the baselines README).",
];

export const compareBackfill = Effect.fn("evals.structuring.backfill.compare")(function* ({
  a,
  b,
}: BackfillCompareOptions) {
  const [left, right] = yield* Effect.all([
    readJsonFixture(a, BackfillArtifactSchema),
    readJsonFixture(b, BackfillArtifactSchema),
  ]);

  yield* Console.log(
    Array.join(
      renderComparison({ a: { path: a, artifact: left }, b: { path: b, artifact: right } }),
      "\n",
    ),
  );
});
