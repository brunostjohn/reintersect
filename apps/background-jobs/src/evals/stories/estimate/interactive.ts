import type { SuitePlanContext } from "#evals/stories/types";
import { Array, Effect, Number } from "effect";
import { CHARS_PER_TOKEN, tokensOf } from "#evals/stories/estimate/themes";
import {
  calibrationRow,
  JUDGE_OUTPUT_TOKENS,
  row,
  WRITER_REPAIR_FACTOR,
} from "#evals/stories/estimate/writer";
import { adherencePrompt } from "#evals/stories/interactive/adherence";
import { ADHERENCE_CALIBRATION } from "#evals/stories/interactive/adherenceExamples";
import { runInteractiveReplay } from "#evals/stories/interactive/replay";
import { ORACLE_INTERACTIVE_STAGES } from "#evals/stories/interactive/stages";

export const AGENT_OUTPUT_TOKENS = 250;

export const STEER_OUTPUT_TOKENS = 150;

export const ADHERENCE_CASE_TOKENS = 220;

const meanTokens = (chars: ReadonlyArray<number>) =>
  Number.sumAll(Array.map(chars, (each) => Math.ceil(each / CHARS_PER_TOKEN))) /
  Math.max(1, chars.length);

export const planInteractive = ({ corpora, runs, models }: SuitePlanContext) =>
  Effect.map(
    Effect.orDie(
      Effect.forEach(corpora, (corpus) =>
        runInteractiveReplay({ stages: ORACLE_INTERACTIVE_STAGES, corpus }),
      ),
    ),
    (perCorpus) => {
      const reports = Array.filter(
        Array.flatten(perCorpus),
        (report) => report.promptChars !== null,
      );
      const [steers, agents] = Array.partition(reports, ({ kind }) => kind === "agent");
      const promptChars = (rows: typeof reports) =>
        Array.map(rows, ({ promptChars: chars }) => chars ?? 0);
      const judgeInput = tokensOf(
        adherencePrompt({ request: "", before: "", after: "" }).instructions,
      );

      return [
        ...Array.flatMap(models.candidates, (model) => [
          row({
            label: "/agent segment (real prompt per request) plus a rewrite allowance",
            model,
            reasoning: "medium",
            route: models.route,
            calls: agents.length * runs * WRITER_REPAIR_FACTOR,
            inputPerCall: meanTokens(promptChars(agents)),
            outputPerCall: AGENT_OUTPUT_TOKENS,
          }),
          row({
            label: "steer rewrite (real prompt per request) plus a repair allowance",
            model,
            reasoning: "medium",
            route: models.route,
            calls: steers.length * runs * WRITER_REPAIR_FACTOR,
            inputPerCall: meanTokens(promptChars(steers)),
            outputPerCall: STEER_OUTPUT_TOKENS,
          }),
          row({
            label: `adherence judge for the ${model} run`,
            model: models.judge,
            reasoning: "low",
            route: models.route,
            calls: reports.length * runs,
            inputPerCall: judgeInput + ADHERENCE_CASE_TOKENS,
            outputPerCall: JUDGE_OUTPUT_TOKENS,
          }),
        ]),
        calibrationRow({
          label: "adherence calibration (stories interactive calibrate)",
          model: models.judge,
          reasoning: "low",
          route: models.route,
          calls: ADHERENCE_CALIBRATION.length,
          inputPerCall:
            judgeInput +
            Number.sumAll(
              Array.map(ADHERENCE_CALIBRATION, (example) =>
                tokensOf(adherencePrompt(example).user),
              ),
            ) /
              ADHERENCE_CALIBRATION.length,
          outputPerCall: JUDGE_OUTPUT_TOKENS,
        }),
      ];
    },
  );
