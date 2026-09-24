import type { MemoryModelRoute } from "@reintersect/background-jobs/memory";
import type { SearchAnswer } from "#schema/index";
import type { searchAnswerRetrieval } from "#searchAnswer/retrieval";
import { buildAnswerPrompt, SEARCH_ANSWER_PROMPT_VERSION } from "@reintersect/agent-memory/prompts";
import { generateSubscriptionText } from "@reintersect/background-jobs/memory";
import { Duration, Effect, Option } from "effect";
import { searchAnswerCitations } from "#searchAnswer/citations";

export const SEARCH_ANSWER_TIMEOUT = Duration.seconds(8);

const SEARCH_ANSWER_NAME = "search_answer";
const SEARCH_ANSWER_PROMPT_REF = {
  name: "search-answer",
  version: SEARCH_ANSWER_PROMPT_VERSION,
};
const NO_ANSWER = "NO_ANSWER";

export type SearchAnswerSources = Effect.Effect.Success<ReturnType<typeof searchAnswerRetrieval>>;

export type SearchAnswerSubscriptionRoute = Extract<MemoryModelRoute, { kind: "subscription" }>;

export interface SearchAnswerTextOptions {
  readonly query: string;
  readonly route: SearchAnswerSubscriptionRoute;
  readonly sources: SearchAnswerSources;
}

export const searchAnswerText = Effect.fn("search.answer.generate")(function* ({
  query,
  route,
  sources: { candidates, facts, passages, people },
}: SearchAnswerTextOptions) {
  const generated = yield* generateSubscriptionText({
    instructions: undefined,
    model: route.model,
    modelProvider: route.modelProvider,
    prompt: buildAnswerPrompt({ facts, passages, people, query }),
    promptRef: SEARCH_ANSWER_PROMPT_REF,
    properties: {
      feature: SEARCH_ANSWER_NAME,
      fact_count: facts.length,
      passage_count: passages.length,
      person_count: people.length,
      prompt_version: SEARCH_ANSWER_PROMPT_VERSION,
    },
    reasoningEffort: route.reasoningEffort,
    spanName: SEARCH_ANSWER_NAME,
    timeout: SEARCH_ANSWER_TIMEOUT,
    userId: route.userId,
  }).pipe(
    Effect.provide(route.services),
    Effect.timeout(SEARCH_ANSWER_TIMEOUT),
    Effect.tapError((error) => Effect.logWarning("The search answer generation failed", error)),
    Effect.option,
  );

  if (Option.isNone(generated)) return Option.none<SearchAnswer>();

  const { answer, citations } = searchAnswerCitations({
    answer: generated.value.text,
    candidates,
  });

  if (answer.length === 0 || answer === NO_ANSWER) return Option.none<SearchAnswer>();

  return Option.some<SearchAnswer>({
    answer,
    citations,
    modelProvider: route.modelProvider,
    promptVersion: SEARCH_ANSWER_PROMPT_VERSION,
    latencyMs: generated.value.durationMs,
  });
});
