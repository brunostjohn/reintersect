import type { SimilarCandidate } from "#memory/postLinkSimilar";
import { Array, Config, Effect, HashMap, Option, Order, pipe, Schema } from "effect";
import { generateObject } from "#ai";
import { SIMILAR_LINK_LIMIT } from "#memory/postLinkScoring";

const DEFAULT_POST_LINK_JUDGE_MODEL = "openai/gpt-6-luna:floor";

export const POST_LINK_JUDGE_PROMPT_VERSION = "2026-10-12";

export const POST_LINK_JUDGE_CONFIDENCE_MIN = 0.8;

export const POST_LINK_EXPLANATION_MAX_WORDS = 18;

const JUDGE_EXCERPT_LIMIT = 700;

const JUDGE_INSTRUCTIONS = `You judge whether other items in a team's workspace are genuinely related to one conversation the reader has just finished reading, and you explain each real connection in one sentence written for that reader. An item is a conversation, a pull request, an issue, or a meeting's notes.

Related means one of these holds:
- The item and the conversation are about the same specific piece of work: the same feature being built, the same decision, the same incident or bug, the same customer, the same document or deck, the same plan.
- One depends on, continues, extends, implements, supersedes, answers, or was triggered by the other, in either direction. An earlier or later step of the same concrete work counts: the release this one extends, the draft this one revises, the proposal this one implements, the report that prompted this one.

Not related, even when they overlap: sharing a product, a theme, a vocabulary, a circle, or the same people; covering the same general area (search, onboarding, AI, growth) without the same concrete work; restating a philosophy or positioning that many items in this workspace restate.

Most candidates are not related. Keeping none is the expected outcome for most conversations. When unsure, say not related.

For each related item, write the explanation for someone who has just read the conversation and has not seen the item:
- One sentence, at most eighteen words, no preamble.
- Do not restate what the conversation is about; the reader already knows it.
- Say what the item adds, changes, decides, implements, precedes, answers, or follows relative to the conversation, and name the concrete shared work.
- Lead with the item's role: what it decided, proposed, reported, drafted, asked, implemented, or shipped.
- Never describe the two together ("both", "these two", "this conversation and that one").

Good explanations:
- Decided the set-date onboarding rule this question is asking about.
- Implements the fallback ladder for search results proposed here.
- Reports the results-ordering bug the search redesign here is meant to fix.
- Meeting where Fabia's customer raised the pricing objection discussed here.

Bad explanations:
- Both conversations address the search experience.
- It directly continues the discussion about onboarding.
- This issue is related to the current search bar discussion.

Return one verdict per candidate id, copied exactly, with: related (true or false), confidence (a number from 0 to 1; 0.9 or above only when the same concrete work is named explicitly in both; below 0.6 whenever the link rests on theme, vocabulary, or people), and explanation (empty when not related).`;

const judgeModel = Config.string("AI_POST_LINK_JUDGE_MODEL").pipe(
  Config.withDefault(DEFAULT_POST_LINK_JUDGE_MODEL),
);

export const PostLinkVerdictsSchema = Schema.Struct({
  verdicts: Schema.Array(
    Schema.Struct({
      id: Schema.String.annotations({
        description: "The candidate conversation id, copied exactly from the candidate list",
      }),
      related: Schema.Boolean.annotations({
        description: "True only when the two conversations cover the same specific piece of work",
      }),
      confidence: Schema.Number.annotations({
        description:
          "A number from 0 to 1, at or above 0.9 only when the same concrete work is named explicitly in both",
      }),
      explanation: Schema.String.annotations({
        description:
          "One sentence of at most eighteen words saying what the candidate adds relative to the source, empty when related is false",
      }),
    }),
  ).annotations({ description: "One entry for each candidate conversation, in the order given" }),
});

export type JudgeCandidateKind = "conversation" | "pull request" | "issue" | "meeting notes";

export interface JudgeCandidate extends SimilarCandidate {
  readonly excerpt: string;
  readonly kind?: JudgeCandidateKind;
  readonly title: string;
}

export interface JudgeSource {
  readonly excerpt: string;
  readonly postId: string;
  readonly title: string;
}

export interface JudgedLink {
  readonly postId: string;
  readonly reason: string;
  readonly score: number;
}

export interface JudgePostLinksOptions {
  readonly candidates: ReadonlyArray<JudgeCandidate>;
  readonly limit?: number;
  readonly source: JudgeSource;
}

export interface PostLinkVerdict {
  readonly confidence: number;
  readonly explanation: string;
  readonly id: string;
  readonly related: boolean;
}

export interface SelectJudgedLinksOptions {
  readonly candidates: ReadonlyArray<JudgeCandidate>;
  readonly limit?: number;
  readonly verdicts: ReadonlyArray<PostLinkVerdict>;
}

const byScore = Order.mapInput(Order.reverse(Order.number), (link: JudgedLink) => link.score);

export const excerptFor = (text: string) =>
  text.replace(/\s+/gu, " ").trim().slice(0, JUDGE_EXCERPT_LIMIT);

export const explanationLabel = (explanation: string) => {
  const trimmed = explanation.replace(/\s+/gu, " ").trim().replace(/[.]+$/u, "");
  const words = trimmed.split(" ").filter((word) => word.length > 0);

  return words.length === 0 || words.length > POST_LINK_EXPLANATION_MAX_WORDS
    ? Option.none<string>()
    : Option.some(trimmed);
};

export const buildPostLinkJudgePrompt = ({ candidates, source }: JudgePostLinksOptions) =>
  [
    JUDGE_INSTRUCTIONS,
    "",
    "The conversation being read:",
    `Title: ${source.title}`,
    `Excerpt: ${source.excerpt}`,
    "",
    "Candidates:",
    ...Array.map(
      candidates,
      ({ excerpt, kind, postId, title }) =>
        `id: ${postId}\nKind: ${kind ?? "conversation"}\nTitle: ${title}\nExcerpt: ${excerpt}`,
    ),
  ].join("\n");

export const selectJudgedLinks = ({
  candidates,
  limit = SIMILAR_LINK_LIMIT,
  verdicts,
}: SelectJudgedLinksOptions) => {
  const scores = HashMap.fromIterable(
    Array.map(candidates, ({ postId, score }) => [postId, score] as const),
  );

  return pipe(
    verdicts,
    Array.filter(
      ({ confidence, related }) => related && confidence >= POST_LINK_JUDGE_CONFIDENCE_MIN,
    ),
    Array.dedupeWith((left, right) => left.id === right.id),
    Array.filterMap(({ explanation, id }) =>
      Option.all({
        reason: explanationLabel(explanation),
        score: HashMap.get(scores, id),
      }).pipe(Option.map(({ reason, score }) => ({ postId: id, reason, score }))),
    ),
    Array.sort(byScore),
    Array.take(limit),
  );
};

export const judgePostLinks = Effect.fn("memory.postLinks.judge")(function* (
  options: JudgePostLinksOptions,
) {
  const model = yield* judgeModel;

  if (Array.isEmptyReadonlyArray(options.candidates)) {
    return Option.some(Array.empty<JudgedLink>());
  }

  return yield* generateObject({
    model,
    prompt: buildPostLinkJudgePrompt(options),
    schema: PostLinkVerdictsSchema,
    reasoningEffort: "low",
    observability: {
      spanName: "post_link_judge",
      prompt: { name: "post-link-judge", version: POST_LINK_JUDGE_PROMPT_VERSION },
    },
  }).pipe(
    Effect.map(({ value }) =>
      Option.some(
        selectJudgedLinks({
          candidates: options.candidates,
          limit: options.limit,
          verdicts: value.verdicts,
        }),
      ),
    ),
    Effect.catchAll((cause) =>
      Effect.logWarning("Skipped the post link judge", {
        cause,
        postId: options.source.postId,
      }).pipe(Effect.as(Option.none<ReadonlyArray<JudgedLink>>())),
    ),
  );
});
