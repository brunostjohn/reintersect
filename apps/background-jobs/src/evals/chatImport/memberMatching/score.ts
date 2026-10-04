import type {
  FalsePositive,
  MatchingCategory,
  MatchingIdentity,
  MemberResult,
  RunMetrics,
} from "#evals/chatImport/memberMatching/types";
import { Array, Number, Option, pipe, Record } from "effect";
import { MATCHING_CATEGORIES } from "#evals/chatImport/memberMatching/types";

export const JEV_USD_PER_INPUT_TOKEN = 0.042 / 1_000_000;

export const metricsAtFloor = (row: RunMetrics, floor: MatchingIdentity["floor"]) =>
  floor === "high" ? row.high : row.medium;

type Floor = "high" | "medium";

export const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? null : numerator / denominator;

const suggestionAt = (result: MemberResult, floor: Floor) =>
  floor === "high" ? result.suggestedHigh : result.suggestedMedium;

const matchableOf = (results: ReadonlyArray<MemberResult>) =>
  Array.filter(results, (result) => result.gold !== null);

const floorMetrics = (results: ReadonlyArray<MemberResult>, floor: Floor) => {
  const suggested = Array.filter(results, (result) => suggestionAt(result, floor) !== null);
  const correct = Array.filter(
    suggested,
    (result) => suggestionAt(result, floor) === result.gold,
  ).length;

  return {
    suggestions: suggested.length,
    correct,
    falsePositives: suggested.length - correct,
    precision: ratio(correct, suggested.length),
    recall: ratio(correct, matchableOf(results).length),
  };
};

const shortlistHits = (results: ReadonlyArray<MemberResult>) =>
  Array.filter(matchableOf(results), (result) =>
    Option.exists(Option.fromNullable(result.gold), (gold) =>
      Array.contains(result.shortlist, gold),
    ),
  );

const labelled = (result: MemberResult, personId: string | null) =>
  Option.match(Option.fromNullable(personId), {
    onNone: () => null,
    onSome: (id) => `${Option.getOrElse(Record.get(result.labels, id), () => "unknown")} (${id})`,
  });

const falsePositivesAt = (results: ReadonlyArray<MemberResult>, floor: Floor) =>
  Array.filterMap(results, (result) =>
    pipe(
      Option.fromNullable(suggestionAt(result, floor)),
      Option.filter((picked) => picked !== result.gold),
      Option.map(
        (picked) =>
          ({
            run: result.run,
            floor,
            caseId: result.caseId,
            memberName: result.memberName,
            picked: labelled(result, picked) ?? picked,
            gold: labelled(result, result.gold),
          }) satisfies FalsePositive,
      ),
    ),
  );

interface CategoryScope {
  readonly results: ReadonlyArray<MemberResult>;
  readonly online: boolean;
}

const categoryMetrics = ({ results, online }: CategoryScope, category: MatchingCategory) => {
  const inCategory = Array.filter(results, (result) => Array.contains(result.categories, category));

  return Option.liftPredicate(
    {
      category,
      members: inCategory.length,
      matchable: matchableOf(inCategory).length,
      shortlistRecall: ratio(shortlistHits(inCategory).length, matchableOf(inCategory).length),
      high: online
        ? floorMetrics(inCategory, "high")
        : { suggestions: 0, correct: 0, falsePositives: 0, precision: null, recall: null },
    },
    () => Array.isNonEmptyReadonlyArray(inCategory),
  );
};

export interface ScoreRunOptions {
  readonly run: number;
  readonly online: boolean;
  readonly results: ReadonlyArray<MemberResult>;
  readonly durationMs: number;
}

export const scoreRun = ({ run, online, results, durationMs }: ScoreRunOptions) => {
  const matchable = matchableOf(results);
  const hits = shortlistHits(results);
  const answered = (by: MemberResult["answeredBy"]) =>
    Array.filter(results, (result) => result.answeredBy === by).length;

  return {
    run,
    members: results.length,
    matchable: matchable.length,
    goldNull: results.length - matchable.length,
    shortlisted: Array.filter(results, (result) => Array.isNonEmptyReadonlyArray(result.shortlist))
      .length,
    shortlistRecall: ratio(hits.length, matchable.length),
    shortlistMisses: Array.map(
      Array.filter(matchable, (result) => !Array.contains(hits, result)),
      (result) => `${result.caseId} ${result.memberName}`,
    ),
    high: online ? floorMetrics(results, "high") : null,
    medium: online ? floorMetrics(results, "medium") : null,
    calls: {
      jev: answered("jev"),
      llm: answered("llm"),
      jevFallbacks: Array.filter(results, (result) => result.jevFallback).length,
      unanswered: answered("none"),
      invalid: Array.filter(results, (result) => result.invalid).length,
    },
    costUsd: Number.sumAll(Array.map(results, (result) => result.costUsd)),
    jevInputTokens: Number.sumAll(Array.map(results, (result) => result.jevInputTokens)),
    durationMs,
    categories: Array.filterMap(MATCHING_CATEGORIES, (category) =>
      categoryMetrics({ results, online }, category),
    ),
    falsePositives: online
      ? [...falsePositivesAt(results, "high"), ...falsePositivesAt(results, "medium")]
      : [],
  };
};
