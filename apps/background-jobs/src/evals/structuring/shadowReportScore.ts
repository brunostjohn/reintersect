import type {
  ShadowCorrectionRow,
  ShadowLabeller,
  ShadowPlacementRow,
} from "#evals/structuring/types";
import {
  exactMatchScore,
  precisionRecall,
  ratio,
  smalltalkAsSingletons,
} from "@reintersect/chat-structuring/metrics";
import { Array, Number, Option, pipe, Record } from "effect";
import { scoreCorrections } from "#evals/structuring/shadowReportCorrections";
import {
  earliestRow,
  isAttempt,
  isEscalated,
  isStructurerRow,
  labelWith,
  latencySummary,
  latestRow,
  newLabelAliases,
  sameCategory,
} from "#evals/structuring/shadowReportLabels";

const PER_THOUSAND = 1000;

const FRONTIER = "frontier";

const CASCADE = "cascade";

const pairKey = ({ requestKey, messageId }: ShadowPlacementRow) =>
  `${requestKey}\u0000${messageId}`;

const groupBy = (
  rows: ReadonlyArray<ShadowPlacementRow>,
  key: (row: ShadowPlacementRow) => string,
) => Record.toEntries(Array.groupBy(rows, key));

const sumOf = (values: ReadonlyArray<number | null>) =>
  Number.sumAll(Array.filterMap(values, Option.fromNullable));

export const scorePipeline = (rows: ReadonlyArray<ShadowPlacementRow>) => {
  const attempted = Array.filter(rows, isAttempt);
  const placed = Array.filter(attempted, ({ pass }) => pass === "place");
  const messages = Array.dedupe(Array.map(rows, ({ messageId }) => messageId)).length;
  const spend = sumOf(Array.map(rows, (row) => row.costUsd));
  const calls = Array.dedupeWith(
    attempted,
    (left, right) => left.requestKey === right.requestKey && left.role === right.role,
  );

  return {
    rows: rows.length,
    messages,
    escalationRate: ratio(Array.filter(placed, isEscalated).length, placed.length),
    unavailableRate: ratio(
      Array.filter(rows, ({ outcome }) => outcome === "unavailable").length,
      rows.length,
    ),
    costUsd: spend,
    costPer1kMessages: ratio(spend * PER_THOUSAND, messages),
    callLatency: latencySummary(
      Array.filterMap(calls, (call) => Option.fromNullable(call.latencyMs)),
    ),
  };
};

export const scoreAgreement = (rows: ReadonlyArray<ShadowPlacementRow>, label: ShadowLabeller) => {
  const shadows = new Map(
    Array.map(
      Array.filter(rows, ({ role }) => role === "shadow"),
      (row) => [pairKey(row), row] as const,
    ),
  );
  const labelled = Array.filterMap(
    Array.filter(rows, ({ role }) => role === "primary"),
    (primary) =>
      pipe(
        Option.fromNullable(shadows.get(pairKey(primary))),
        Option.flatMap((shadow) => Option.all([label(primary), label(shadow)])),
        Option.map(([left, right]) => ({ pass: primary.pass, agreed: sameCategory(left, right) })),
      ),
  );
  const agreementOf = (pairs: ReadonlyArray<{ readonly agreed: boolean }>) => ({
    pairs: pairs.length,
    agreement: ratio(Array.filter(pairs, ({ agreed }) => agreed).length, pairs.length),
  });

  return {
    ...agreementOf(labelled),
    byPass: Record.map(
      Array.groupBy(labelled, ({ pass }) => pass),
      agreementOf,
    ),
  };
};

const finalLabels = (rows: ReadonlyArray<ShadowPlacementRow>, label: ShadowLabeller) =>
  new Map(
    Array.filterMap(
      groupBy(rows, ({ messageId }) => messageId),
      ([messageId, messageRows]) =>
        pipe(
          latestRow(Array.filter(messageRows, (row) => Option.isSome(label(row)))),
          Option.flatMap(label),
          Option.map((value) => [messageId, value] as const),
        ),
    ),
  );

const teamFrontierAgreement = (rows: ReadonlyArray<ShadowPlacementRow>, label: ShadowLabeller) => {
  const frontier = finalLabels(
    Array.filter(rows, ({ pipeline }) => pipeline === FRONTIER),
    label,
  );
  const cascade = finalLabels(
    Array.filter(rows, ({ pipeline }) => pipeline === CASCADE),
    label,
  );
  const common = Array.filter(Array.fromIterable(frontier.keys()), (id) => cascade.has(id));
  const clusteringOf = (labels: ReadonlyMap<string, string>) =>
    smalltalkAsSingletons(new Map(Array.map(common, (id) => [id, labels.get(id) ?? ""] as const)));
  const pair = { gold: clusteringOf(frontier), predicted: clusteringOf(cascade) };

  return {
    messages: common.length,
    sameLabel: Array.filter(common, (id) => frontier.get(id) === cascade.get(id)).length,
    exact: exactMatchScore({ ...pair, singletons: "exclude" }),
    withSingletons: exactMatchScore({ ...pair, singletons: "include" }),
  };
};

type TeamAgreement = ReturnType<typeof teamFrontierAgreement>;

const pooledF1 = (
  teams: ReadonlyArray<TeamAgreement>,
  pick: (team: TeamAgreement) => TeamAgreement["exact"],
) => {
  const score = precisionRecall({
    truePositives: Number.sumAll(Array.map(teams, (team) => pick(team).matched)),
    predicted: Number.sumAll(Array.map(teams, (team) => pick(team).predicted)),
    actual: Number.sumAll(Array.map(teams, (team) => pick(team).gold)),
  });

  return { precision: 100 * score.precision, recall: 100 * score.recall, f1: 100 * score.f1 };
};

export const scoreCascadeAgainstFrontier = (
  rows: ReadonlyArray<ShadowPlacementRow>,
  label: ShadowLabeller,
) => {
  const teams = Array.map(
    groupBy(rows, ({ teamId }) => teamId),
    ([, teamRows]) => teamFrontierAgreement(teamRows, label),
  );
  const messages = Number.sumAll(Array.map(teams, (team) => team.messages));

  return {
    messages,
    accuracy: ratio(Number.sumAll(Array.map(teams, (team) => team.sameLabel)), messages),
    emF1: pooledF1(teams, (team) => team.exact),
    emF1WithSingletons: pooledF1(teams, (team) => team.withSingletons),
  };
};

export const scoreLabelLatency = (rows: ReadonlyArray<ShadowPlacementRow>, label: ShadowLabeller) =>
  Record.map(
    Array.groupBy(
      Array.filter(rows, (row) => row.role === "primary" && Option.isSome(label(row))),
      ({ pipeline }) => pipeline,
    ),
    (pipelineRows) => {
      const perMessage = Array.map(
        groupBy(pipelineRows, ({ messageId }) => messageId),
        ([, messageRows]) => messageRows,
      );
      const delays = (pick: typeof latestRow) =>
        Array.filterMap(perMessage, (messageRows) =>
          Option.map(pick(messageRows), ({ atMs, messageAtMs }) => Math.max(0, atMs - messageAtMs)),
        );

      return {
        first: latencySummary(delays(earliestRow)),
        final: latencySummary(delays(latestRow)),
      };
    },
  );

export interface ShadowReportInput {
  readonly rows: ReadonlyArray<ShadowPlacementRow>;
  readonly corrections: ReadonlyArray<ShadowCorrectionRow>;
}

export const buildShadowReport = ({ rows, corrections }: ShadowReportInput) => {
  const label = labelWith(newLabelAliases(rows));
  const machine = Array.filter(rows, isStructurerRow);

  return {
    rows: rows.length,
    messages: Array.dedupe(Array.map(machine, ({ messageId }) => messageId)).length,
    circles: Array.dedupe(Array.map(machine, ({ teamId }) => teamId)).length,
    pipelines: Record.map(
      Array.groupBy(machine, ({ pipeline }) => pipeline),
      scorePipeline,
    ),
    agreement: scoreAgreement(machine, label),
    cascadeAgainstFrontier: scoreCascadeAgainstFrontier(machine, label),
    labelLatency: scoreLabelLatency(machine, label),
    corrections: scoreCorrections({ rows, corrections, label }),
  };
};

export type ShadowReport = ReturnType<typeof buildShadowReport>;
