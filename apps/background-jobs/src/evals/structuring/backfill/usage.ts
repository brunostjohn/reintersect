import type {
  BackfillBatchRecord,
  BackfillCallRecord,
  BackfillPass,
  CallUsage,
} from "#evals/structuring/backfill/types";
import { Array, Option, Record, Schema } from "effect";
import { percentile } from "#evals/structuring/shadowReportLabels";

const LatencySchema = Schema.Struct({
  count: Schema.Number,
  p50Ms: Schema.NullOr(Schema.Number),
  p90Ms: Schema.NullOr(Schema.Number),
});

const PassUsageSchema = Schema.Struct({
  batches: Schema.Number,
  targets: Schema.Number,
  calls: Schema.Number,
  meanContextLines: Schema.Number,
  meanCards: Schema.Number,
  latency: LatencySchema,
});

export const BackfillUsageSchema = Schema.Struct({
  calls: Schema.Number,
  repairs: Schema.Number,
  failed: Schema.Number,
  failures: Schema.Record({ key: Schema.String, value: Schema.Number }),
  malformed: Schema.Number,
  invalid: Schema.Number,
  unplaced: Schema.Number,
  place: PassUsageSchema,
  recheck: PassUsageSchema,
  tokens: Schema.Struct({
    input: Schema.Number,
    cachedInput: Schema.Number,
    output: Schema.Number,
    reasoning: Schema.Number,
    unreported: Schema.Number,
  }),
  costUsd: Schema.Number,
  unpriced: Schema.Number,
  latency: LatencySchema,
});

export type BackfillUsage = typeof BackfillUsageSchema.Type;

const total = <A>(items: ReadonlyArray<A>, pick: (item: A) => number) =>
  Array.reduce(items, 0, (sum, item) => sum + pick(item));

const mean = <A>(items: ReadonlyArray<A>, pick: (item: A) => number) =>
  items.length === 0 ? 0 : total(items, pick) / items.length;

const tokens = (
  calls: ReadonlyArray<BackfillCallRecord>,
  pick: (usage: CallUsage) => Option.Option<number>,
) => total(calls, ({ usage }) => Option.getOrElse(pick(usage), () => 0));

const latencyOf = (calls: ReadonlyArray<BackfillCallRecord>) => {
  const values = Array.filterMap(calls, ({ outcome, latencyMs }) =>
    Option.liftPredicate(latencyMs, () => outcome !== "failed"),
  );

  return {
    count: values.length,
    p50Ms: Option.getOrNull(percentile(values, 0.5)),
    p90Ms: Option.getOrNull(percentile(values, 0.9)),
  };
};

const passUsage = (records: ReadonlyArray<BackfillBatchRecord>, pass: BackfillPass) => {
  const own = Array.filter(records, (record) => record.pass === pass);
  const calls = Array.flatMap(own, ({ calls: made }) => made);

  return {
    batches: own.length,
    targets: total(own, ({ targets }) => targets),
    calls: calls.length,
    meanContextLines: mean(own, ({ contextLines }) => contextLines),
    meanCards: mean(own, ({ cards }) => cards),
    latency: latencyOf(calls),
  };
};

export const summarizeBackfill = (records: ReadonlyArray<BackfillBatchRecord>) => {
  const calls = Array.flatMap(records, ({ calls: made }) => made);
  const [failed, answered] = Array.partition(calls, ({ outcome }) => outcome !== "failed");

  return {
    calls: calls.length,
    repairs: Array.filter(calls, ({ kind }) => kind === "repair").length,
    failed: failed.length,
    failures: Record.map(
      Array.groupBy(failed, ({ failure }) => Option.getOrElse(failure, () => "unknown")),
      (group) => group.length,
    ),
    malformed: Array.filter(answered, ({ outcome }) => outcome === "malformed").length,
    invalid: Array.filter(
      answered,
      ({ outcome, aliasErrors }) => outcome === "answered" && aliasErrors > 0,
    ).length,
    unplaced: total(records, ({ unplaced }) => unplaced),
    place: passUsage(records, "place"),
    recheck: passUsage(records, "recheck"),
    tokens: {
      input: tokens(answered, ({ inputTokens }) => inputTokens),
      cachedInput: tokens(answered, ({ cachedInputTokens }) => cachedInputTokens),
      output: tokens(answered, ({ outputTokens }) => outputTokens),
      reasoning: tokens(answered, ({ reasoningTokens }) => reasoningTokens),
      unreported: Array.filter(answered, ({ usage }) => Option.isNone(usage.inputTokens)).length,
    },
    costUsd: total(answered, ({ costUsd }) => Option.getOrElse(costUsd, () => 0)),
    unpriced: Array.filter(answered, ({ costUsd }) => Option.isNone(costUsd)).length,
    latency: latencyOf(calls),
  } satisfies BackfillUsage;
};

const milliseconds = (value: number | null) => (value === null ? "-" : `${Math.round(value)} ms`);

const latencyText = ({ p50Ms, p90Ms }: BackfillUsage["latency"]) =>
  `p50 ${milliseconds(p50Ms)}, p90 ${milliseconds(p90Ms)}`;

export const renderBackfillUsage = (usage: BackfillUsage) => [
  `place: ${usage.place.batches} batches of ${usage.place.targets} messages, on average ${usage.place.meanContextLines.toFixed(1)} earlier chat lines and ${usage.place.meanCards.toFixed(1)} cards in the prompt; recheck: ${usage.recheck.batches} batches of ${usage.recheck.targets} messages`,
  `model calls: ${usage.calls} (${usage.place.calls} place, ${usage.recheck.calls} recheck, ${usage.repairs} of them repairs); ${usage.failed} failed, ${usage.malformed} unparseable, ${usage.invalid} invalid answers, ${usage.unplaced} messages left unplaced`,
  `tokens: ${usage.tokens.input} input (${usage.tokens.cachedInput} cached), ${usage.tokens.output} output (${usage.tokens.reasoning} reasoning)${usage.tokens.unreported > 0 ? `, ${usage.tokens.unreported} calls reported no usage` : ""}; provider cost $${usage.costUsd.toFixed(4)}${usage.unpriced > 0 ? ` plus ${usage.unpriced} unpriced calls` : ""}`,
  `latency per call: place ${latencyText(usage.place.latency)}; recheck ${latencyText(usage.recheck.latency)}; all ${latencyText(usage.latency)}`,
];
