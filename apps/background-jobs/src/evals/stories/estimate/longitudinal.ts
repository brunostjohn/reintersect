import type { SuitePlanContext } from "#evals/stories/types";
import { Array, Effect, Number } from "effect";
import { CHARS_PER_TOKEN } from "#evals/stories/estimate/themes";
import {
  DISTILL_OUTPUT_TOKENS,
  row,
  WRITER_OUTPUT_TOKENS,
  WRITER_REPAIR_FACTOR,
} from "#evals/stories/estimate/writer";
import { runLongitudinalReplay } from "#evals/stories/longitudinal/replay";
import { ORACLE_LONGITUDINAL_STAGES } from "#evals/stories/longitudinal/stages";

const meanTokens = (chars: ReadonlyArray<number>) =>
  Number.sumAll(Array.map(chars, (each) => Math.ceil(each / CHARS_PER_TOKEN))) /
  Math.max(1, chars.length);

export const planLongitudinal = ({ corpora, runs, models }: SuitePlanContext) =>
  Effect.map(
    Effect.orDie(
      Effect.forEach(corpora, (corpus) =>
        runLongitudinalReplay({ stages: ORACLE_LONGITUDINAL_STAGES, corpus, run: 0 }),
      ),
    ),
    (perCorpus) => {
      const weeks = Array.flatMap(Array.flatten(perCorpus), (track) => track.weeks);
      const passes = Array.flatMap(weeks, (week) => week.passes);
      const distills = Array.flatMap(weeks, (week) => week.distillCalls);
      const writerInput = meanTokens(Array.map(passes, ({ promptChars }) => promptChars));
      const distillInput = meanTokens(Array.map(distills, ({ promptChars }) => promptChars));

      return Array.flatMap(models.candidates, (model) => [
        row({
          label: "weekly writer pass (oracle replay shape, real prompt per pass)",
          model,
          reasoning: "medium",
          route: models.route,
          calls: passes.length * runs * WRITER_REPAIR_FACTOR,
          inputPerCall: writerInput,
          outputPerCall: WRITER_OUTPUT_TOKENS,
        }),
        row({
          label: `distill at weeks 4, 8, 12 on the default route, for the ${model} run`,
          model: models.task("distill"),
          reasoning: "medium",
          route: models.route,
          calls: distills.length * runs * WRITER_REPAIR_FACTOR,
          inputPerCall: distillInput,
          outputPerCall: DISTILL_OUTPUT_TOKENS,
        }),
      ]);
    },
  );
