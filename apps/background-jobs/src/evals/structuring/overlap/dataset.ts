import type { OverlapPair } from "#evals/structuring/overlap/types";
import { Array, Either, Option, Record } from "effect";
import { check, duplicateIds } from "#evals/structuring/lanes/shared";
import { buildOverlapPair } from "#evals/structuring/overlap/build";
import { OVERLAP_PRIVATE_CIRCLES } from "#evals/structuring/overlap/pairs";
import { OVERLAP_RELATIONS } from "#evals/structuring/overlap/types";

export const OVERLAP_MIN_PER_RELATION = 4;

export const OVERLAP_MIN_PRIVATE = 3;

export const overlapBalance = (pairs: ReadonlyArray<OverlapPair>) => {
  const built = Array.getRights(Array.map(pairs, buildOverlapPair));
  const [eligible, gated] = Array.partition(built, ({ gate }) => Option.isSome(gate));

  return {
    pairs: pairs.length,
    judged: eligible.length,
    gated: gated.length,
    relations: Array.map(OVERLAP_RELATIONS, (relation) => ({
      relation,
      judged: Array.filter(eligible, ({ pair }) => pair.relation === relation).length,
    })),
  };
};

export type OverlapBalance = ReturnType<typeof overlapBalance>;

const pairIssues = (pair: OverlapPair) => [
  ...check(pair.note.trim() !== "", `${pair.id}: no note`),
  ...check(pair.source !== pair.candidate, `${pair.id}: a conversation can't pair with itself`),
  ...Either.match(buildOverlapPair(pair), { onLeft: (issues) => issues, onRight: () => [] }),
];

const balanceIssues = ({ gated, relations }: OverlapBalance) => [
  ...check(
    gated >= OVERLAP_MIN_PRIVATE,
    `${gated} pairs stop at the private circle gate, at least ${OVERLAP_MIN_PRIVATE} are needed`,
  ),
  ...Array.flatMap(relations, ({ relation, judged }) =>
    check(
      judged >= OVERLAP_MIN_PER_RELATION,
      `${judged} judged pairs are ${relation}, at least ${OVERLAP_MIN_PER_RELATION} are needed`,
    ),
  ),
];

const privateScriptIssues = (pairs: ReadonlyArray<OverlapPair>) =>
  Array.flatMap(Record.keys(OVERLAP_PRIVATE_CIRCLES), (scriptId) =>
    check(
      Array.some(pairs, (pair) => pair.scriptId === scriptId),
      `private circles are listed for ${scriptId}, but no pair uses that script`,
    ),
  );

export const overlapDatasetIssues = (pairs: ReadonlyArray<OverlapPair>) => [
  ...duplicateIds(Array.map(pairs, ({ id }) => id)),
  ...Array.flatMap(pairs, pairIssues),
  ...privateScriptIssues(pairs),
  ...balanceIssues(overlapBalance(pairs)),
];
