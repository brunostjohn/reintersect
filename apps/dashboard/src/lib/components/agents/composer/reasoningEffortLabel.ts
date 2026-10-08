import type { ReasoningEffort } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const reasoningEffortLabel = Match.type<ReasoningEffort>().pipe(
  Match.when(Match.is("low"), () => m.agents_reasoning_effort_low()),
  Match.when(Match.is("medium"), () => m.agents_reasoning_effort_medium()),
  Match.when(Match.is("high"), () => m.agents_reasoning_effort_high()),
  Match.when(Match.is("xhigh"), () => m.agents_reasoning_effort_xhigh()),
  Match.when(Match.is("max"), () => m.agents_reasoning_effort_max()),
  Match.exhaustive,
);
