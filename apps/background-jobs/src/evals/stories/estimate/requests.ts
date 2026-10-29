import type { SuitePlanContext } from "#evals/stories/types";
import { Array, Effect, Number } from "effect";
import { tokensOf } from "#evals/stories/estimate/themes";
import { row, WRITER_REPAIR_FACTOR } from "#evals/stories/estimate/writer";
import { BRIEF_FRAMING_FIXTURES, briefFramingMaterial } from "#evals/stories/leaks/framing";
import { planLeakCalls } from "#evals/stories/leaks/leakPlan";
import { STORY_BRIEF_INSTRUCTIONS } from "#stories/brief/prompt";
import { STORY_GUIDANCE_DISTILL_INSTRUCTIONS } from "#stories/distill/prompt";

const BRIEF_OUTPUT_TOKENS = 900;

const DISTILL_OUTPUT_TOKENS = 500;

const meanTokens = (texts: ReadonlyArray<string>) =>
  Number.sumAll(Array.map(texts, tokensOf)) / Math.max(1, texts.length);

export const planLeaks = ({ corpora, runs, models }: SuitePlanContext) =>
  Effect.map(Effect.forEach(corpora, planLeakCalls), (plans) => {
    const briefs = Array.flatMap(plans, (plan) => plan.briefs);
    const guidance = Array.flatMap(plans, (plan) => plan.guidance);

    return [
      row({
        label: "per-viewer brief",
        model: models.task("brief"),
        reasoning: "medium",
        route: models.route,
        calls: briefs.length * runs * WRITER_REPAIR_FACTOR,
        inputPerCall:
          tokensOf(STORY_BRIEF_INSTRUCTIONS) +
          meanTokens(Array.map(briefs, ({ material }) => material.user)),
        outputPerCall: BRIEF_OUTPUT_TOKENS,
      }),
      row({
        label: "brief framing fixture",
        model: models.task("brief"),
        reasoning: "medium",
        route: models.route,
        calls: BRIEF_FRAMING_FIXTURES.length * runs * WRITER_REPAIR_FACTOR,
        inputPerCall:
          tokensOf(STORY_BRIEF_INSTRUCTIONS) +
          meanTokens(
            Array.map(BRIEF_FRAMING_FIXTURES, (fixture) => briefFramingMaterial(fixture).user),
          ),
        outputPerCall: BRIEF_OUTPUT_TOKENS,
      }),
      row({
        label: "story memory distill",
        model: models.task("distill"),
        reasoning: "medium",
        route: models.route,
        calls: guidance.length * runs * WRITER_REPAIR_FACTOR,
        inputPerCall:
          tokensOf(STORY_GUIDANCE_DISTILL_INSTRUCTIONS) +
          meanTokens(Array.map(guidance, ({ prompt }) => prompt.user)),
        outputPerCall: DISTILL_OUTPUT_TOKENS,
      }),
    ];
  });
