import type { MemoryModelRoute } from "@reintersect/background-jobs/memory";
import type { SearchAnswer } from "#schema/index";
import type { searchAnswerRetrieval } from "#searchAnswer/retrieval";
import { buildAnswerPrompt, SEARCH_ANSWER_PROMPT_VERSION } from "@reintersect/agent-memory/prompts";
import {
  CUSTOM_EMOJI_LEGEND_RENDER_LIMIT,
  type CustomEmojiLegendEntry,
  collectShortcodes,
  resolveCustomEmojiLegend,
} from "@reintersect/background-jobs/emoji";
import { generateSubscriptionText } from "@reintersect/background-jobs/memory";
import { Array, Effect, Option } from "effect";
import { searchAnswerCitations } from "#searchAnswer/citations";

const SEARCH_ANSWER_NAME = "search_answer";
const SEARCH_ANSWER_PROMPT_REF = {
  name: "search-answer",
  version: SEARCH_ANSWER_PROMPT_VERSION,
};
const NO_ANSWER = "NO_ANSWER";

export type SearchAnswerSources = Effect.Effect.Success<ReturnType<typeof searchAnswerRetrieval>>;

export type SearchAnswerSubscriptionRoute = Extract<MemoryModelRoute, { kind: "subscription" }>;

export interface SearchAnswerTextOptions {
  readonly orgId: string;
  readonly query: string;
  readonly route: SearchAnswerSubscriptionRoute;
  readonly sources: SearchAnswerSources;
}

export const searchAnswerText = Effect.fn("search.answer.generate")(function* ({
  orgId,
  query,
  route,
  sources: { candidates, facts, links, passages, people },
}: SearchAnswerTextOptions) {
  const customEmoji = yield* resolveCustomEmojiLegend({
    orgId,
    names: collectShortcodes([
      query,
      ...Array.map(facts, ({ text }) => text),
      ...Array.flatMap(passages, ({ snippet, title }) => [title, snippet]),
    ]),
  }).pipe(
    Effect.map(Array.take(CUSTOM_EMOJI_LEGEND_RENDER_LIMIT)),
    Effect.catchAll((cause) =>
      Effect.logWarning("Left the custom emoji legend out of the search answer", {
        cause,
        orgId,
      }).pipe(Effect.as(Array.empty<CustomEmojiLegendEntry>())),
    ),
  );
  const generated = yield* generateSubscriptionText({
    instructions: undefined,
    model: route.model,
    modelProvider: route.modelProvider,
    prompt: buildAnswerPrompt({ customEmoji, facts, links, passages, people, query }),
    promptRef: SEARCH_ANSWER_PROMPT_REF,
    properties: {
      feature: SEARCH_ANSWER_NAME,
      fact_count: facts.length,
      link_count: links.length,
      passage_count: passages.length,
      person_count: people.length,
      prompt_version: SEARCH_ANSWER_PROMPT_VERSION,
    },
    reasoningEffort: route.reasoningEffort,
    spanName: SEARCH_ANSWER_NAME,
    userId: route.userId,
  }).pipe(
    Effect.provide(route.services),
    Effect.tapError((error) => Effect.logWarning("The search answer generation failed", error)),
    Effect.option,
  );

  if (Option.isNone(generated)) return Option.none<SearchAnswer>();

  const { answer, citations } = searchAnswerCitations({
    answer: generated.value.text,
    candidates,
  });

  if (answer.length === 0 || answer === NO_ANSWER) return Option.none<SearchAnswer>();

  yield* Effect.annotateCurrentSpan({
    "search.answer.citations": citations.length,
    "search.answer.model_provider": route.modelProvider,
  });

  return Option.some<SearchAnswer>({
    answer,
    citations,
    modelProvider: route.modelProvider,
    promptVersion: SEARCH_ANSWER_PROMPT_VERSION,
    latencyMs: generated.value.durationMs,
  });
});
