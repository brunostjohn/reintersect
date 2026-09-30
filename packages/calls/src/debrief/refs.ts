import type { CallDebriefTarget } from "#schema/debrief";
import type { CallSummary } from "#schema/summary";
import { Array, Match, Option, pipe } from "effect";

const ITEM_REF = /^t(\d+)\.i(\d+)$/;

const NEXT_STEP_REF = /^n(\d+)$/;

export const callDebriefRef = (target: CallDebriefTarget) =>
  Match.valueTags(target, {
    item: ({ topic, item }) => `t${topic}.i${item}`,
    nextStep: ({ index }) => `n${index}`,
  });

const itemTarget = (ref: string, summary: CallSummary) =>
  pipe(
    Option.fromNullable(ITEM_REF.exec(ref)),
    Option.map(([, topic, item]) => ({ topic: Number(topic), item: Number(item) })),
    Option.filter(({ topic, item }) =>
      pipe(
        Array.get(summary.topics, topic),
        Option.exists(({ items }) => item < items.length),
      ),
    ),
    Option.map(({ topic, item }): CallDebriefTarget => ({ _tag: "item", topic, item })),
  );

const nextStepTarget = (ref: string, summary: CallSummary) =>
  pipe(
    Option.fromNullable(NEXT_STEP_REF.exec(ref)),
    Option.map(([, index]) => Number(index)),
    Option.filter((index) => index < summary.nextSteps.length),
    Option.map((index): CallDebriefTarget => ({ _tag: "nextStep", index })),
  );

export const parseCallDebriefRef = (ref: string, summary: CallSummary) => {
  const trimmed = ref.trim();

  return Option.orElse(itemTarget(trimmed, summary), () => nextStepTarget(trimmed, summary));
};
