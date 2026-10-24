import type { OverlapRunIdentity } from "#evals/structuring/overlap/artifact";
import type { OverlapBalance } from "#evals/structuring/overlap/dataset";
import type { OverlapReport } from "#evals/structuring/overlap/score";
import { Array } from "effect";
import { STRUCTURING_SAME_TOPIC_PROMPT_VERSION } from "#circleChat/proactive/prompts";
import { confusionLine } from "#evals/structuring/lanes/shared";
import { OVERLAP_PAIRS_VERSION } from "#evals/structuring/overlap/pairs";

export const OVERLAP_SUBSTITUTION_NOTE =
  "the lane's candidate search needs Meilisearch and the database, so the eval judges a fixed pair list; judgeSameTopic loads both cards and people from Prisma, so the eval sends the same prompt (sameTopicPromptParts), schema and route through callModel on cards built from the corpus";

export const renderOverlapBalance = ({ pairs, judged, gated, relations }: OverlapBalance) => [
  `pairs: ${pairs}, ${judged} go to the judge and ${gated} stop at the private circle gate`,
  `judged gold relations: ${Array.join(
    Array.map(relations, ({ relation, judged: count }) => `${relation} ${count}`),
    ", ",
  )}`,
];

export const renderOverlapReport = ({ integrity, gate, thresholds, relations }: OverlapReport) => [
  `integrity: ${integrity.rows}/${integrity.pairs} pairs, ${integrity.judged} judged, ${integrity.failed} failed${
    integrity.firstFailure === null ? "" : ` (first: ${integrity.firstFailure.split("\n")[0]})`
  }, ${integrity.gated} gated, $${integrity.costUsd.toFixed(4)}`,
  `private circle gate: ${gate.gated} pairs never reach the judge, ${gate.gatedSame} of them would be "same" if the circle were public`,
  `"same" at each overlap confidence threshold (a failed judge counts as no match, as in production):`,
  ...Array.map(
    thresholds,
    ({ threshold, levels, confusion }) =>
      `  ${threshold} (${levels.length === 0 ? "no level" : Array.join(levels, ", ")}): ${confusionLine(confusion)}`,
  ),
  "gold relation by judged relation:",
  ...Array.map(
    relations,
    ({ gold, judged, pairs }) => `  gold ${gold}, judged ${judged}: ${pairs}`,
  ),
];

export const overlapIdentityLine = ({
  pairsVersion,
  corpusVersion,
  promptVersion,
  provider,
  model,
  reasoning,
}: OverlapRunIdentity) =>
  `pairs ${pairsVersion} on corpus ${corpusVersion}, same_topic prompt ${promptVersion}, ${provider} ${model} at ${reasoning} reasoning`;

export const overlapVersionWarnings = ({ pairsVersion, promptVersion }: OverlapRunIdentity) => [
  ...(pairsVersion === OVERLAP_PAIRS_VERSION
    ? []
    : [
        `warning: the run used pairs ${pairsVersion}, the code now has ${OVERLAP_PAIRS_VERSION}; answers are matched to today's labels by pair id`,
      ]),
  ...(promptVersion === STRUCTURING_SAME_TOPIC_PROMPT_VERSION
    ? []
    : [
        `warning: the run used prompt ${promptVersion}, the code now has ${STRUCTURING_SAME_TOPIC_PROMPT_VERSION}`,
      ]),
];
