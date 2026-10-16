import type { RetrievedMemory } from "@reintersect/agent-memory";
import type { PostReplyHintCitation, PostReplyHintStatus } from "@reintersect/effect/schema";
import type { GenerationObservability } from "#ai/generationObservability";
import {
  buildReplyHintPrompt,
  isAnswerDeclined,
  parseAnswerCitations,
  REPLY_HINT_PROMPT_VERSION,
} from "@reintersect/agent-memory/prompts";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl, replyQuestionParts } from "@reintersect/effect/utils";
import { Array, Duration, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { generateText, type ReasoningEffort } from "#ai";
import { customEmojiForTexts } from "#emoji/legendForTexts";
import { contentTokens, wordTokens } from "#memory/contentTokens";
import { memoryDecisionsInCircle } from "#memory/memoryDecisions";

export const REPLY_HINT_MODEL = "openai/gpt-6-luna";

const REPLY_HINT_REASONING: ReasoningEffort = "low";

const REPLY_HINT_PROMPT_NAME = "reply-hint";

const MILLIS_PER_SECOND = 1000;
const FOLLOW_UP_QUESTION_TOKENS = HashSet.make("long", "many", "often", "soon", "else");

export interface ReplyHint {
  readonly answer: string | null;
  readonly citations: ReadonlyArray<PostReplyHintCitation>;
  readonly latencyMs: number;
  readonly status: PostReplyHintStatus;
}

export interface ReplyHintDecision {
  readonly decisionId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly title: string;
}

const linkedSource = (sources: RetrievedMemory["sources"]) =>
  pipe(
    Array.findFirst(sources, ({ permalink }) => permalink !== null),
    Option.orElse(() => Array.head(sources)),
  );

const memoryCitation = (
  { createdAt, id, kind, sources, text }: RetrievedMemory,
  decisions: HashMap.HashMap<string, ReplyHintDecision>,
): PostReplyHintCitation =>
  pipe(
    HashMap.get(decisions, id),
    Option.match({
      onNone: (): PostReplyHintCitation => {
        const linked = linkedSource(sources);

        return {
          kind: "memory",
          memoryId: id,
          memoryKind: kind,
          text,
          recordedOn: createdAt.getTime(),
          sourceLabel: Option.getOrNull(Option.map(linked, ({ label }) => label)),
          permalink: Option.getOrNull(
            Option.flatMap(linked, ({ permalink }) => Option.fromNullable(permalink)),
          ),
        };
      },
      onSome: ({ decisionId, postId, teamSlug, title }): PostReplyHintCitation => ({
        kind: "decision",
        decisionId,
        postId,
        teamSlug,
        title,
        permalink: getConversationPermalink({ origin: appUrl, postId, teamSlug }),
      }),
    }),
  );

export interface ReplyHintCitationsOptions {
  readonly decisions: HashMap.HashMap<string, ReplyHintDecision>;
  readonly keys: ReadonlyArray<string>;
  readonly memories: ReadonlyArray<RetrievedMemory>;
}

export const replyHintCitations = ({ decisions, keys, memories }: ReplyHintCitationsOptions) => {
  const candidates = HashMap.fromIterable<string, PostReplyHintCitation>(
    memories.map((memory) => [`m:${memory.id}`, memoryCitation(memory, decisions)] as const),
  );

  return Array.filterMap(keys, (key) => HashMap.get(candidates, key));
};

const REPLY_HINT_OBSERVABILITY = {
  spanName: "memory_reply_hint",
  prompt: { name: REPLY_HINT_PROMPT_NAME, version: REPLY_HINT_PROMPT_VERSION },
  properties: {
    feature: "agent-memory",
    memory_stage: "reply_hint",
    reasoning_effort: REPLY_HINT_REASONING,
  },
} satisfies GenerationObservability;

const generateReplyHint = Effect.fn("memory.replyHint.generate")((prompt: string) =>
  generateText({
    model: REPLY_HINT_MODEL,
    prompt,
    reasoningEffort: REPLY_HINT_REASONING,
    observability: REPLY_HINT_OBSERVABILITY,
  }).pipe(
    Effect.tapError((error) => Effect.logWarning("The reply hint generation failed", error)),
    Effect.map(({ text }) => text),
    Effect.option,
  ),
);

export interface GroundedReplyMemoriesOptions {
  readonly memories: ReadonlyArray<RetrievedMemory>;
  readonly question: string;
  readonly groundingText?: string;
}

export const groundedReplyMemories = ({
  memories,
  question,
  groundingText = "",
}: GroundedReplyMemoriesOptions) => {
  const { body, names } = replyQuestionParts(question);
  const named = HashSet.fromIterable(wordTokens(names.join(" ")));
  const questionTokens = contentTokens(body);
  const refersToContext =
    /\b(?:it|this|that|these|those|they|them|there)\b/iu.test(body) ||
    (Array.isNonEmptyReadonlyArray(questionTokens) &&
      Array.every(questionTokens, (token) => HashSet.has(FOLLOW_UP_QUESTION_TOKENS, token)));
  const asked = pipe(
    contentTokens(refersToContext ? `${groundingText} ${body}` : body),
    Array.filter((token) => !HashSet.has(named, token)),
    HashSet.fromIterable,
  );

  if (HashSet.size(asked) === 0) return Array.empty<RetrievedMemory>();

  return Array.filter(memories, ({ text }) =>
    Array.some(wordTokens(text), (token) => HashSet.has(asked, token)),
  );
};

export interface BuildReplyHintOptions {
  readonly context?: string;
  readonly groundingText?: string;
  readonly memories: ReadonlyArray<RetrievedMemory>;
  readonly orgId: string;
  readonly question: string;
  readonly teamId: string;
}

export const buildReplyHint = Effect.fn("memory.replyHint.build")(function* ({
  context,
  groundingText,
  memories,
  orgId,
  question,
  teamId,
}: BuildReplyHintOptions) {
  const grounded = groundedReplyMemories({ memories, question, groundingText });

  if (Array.isEmptyReadonlyArray(grounded)) {
    return { answer: null, citations: [], latencyMs: 0, status: "none" } satisfies ReplyHint;
  }

  const customEmoji = yield* customEmojiForTexts({
    orgId,
    texts: [context ?? "", question, ...Array.map(grounded, ({ text }) => text)],
  });
  const prompt = buildReplyHintPrompt({
    context,
    customEmoji,
    facts: grounded.map(({ createdAt, id, text }) => ({
      date: Math.floor(createdAt.getTime() / MILLIS_PER_SECOND),
      id,
      text,
    })),
    passages: [],
    query: question,
  });
  const [elapsed, generated] = yield* Effect.timed(generateReplyHint(prompt));
  const latencyMs = Duration.toMillis(elapsed);

  if (Option.isNone(generated)) {
    return { answer: null, citations: [], latencyMs, status: "failed" } satisfies ReplyHint;
  }

  const { answer, keys } = parseAnswerCitations(generated.value);

  if (answer.length === 0 || isAnswerDeclined(answer)) {
    return { answer: null, citations: [], latencyMs, status: "none" } satisfies ReplyHint;
  }

  const decisions = yield* memoryDecisionsInCircle({
    memoryIds: grounded.map(({ id }) => id),
    teamId,
  });
  const citations = replyHintCitations({ decisions, keys, memories: grounded });

  if (citations.length === 0 || citations.length !== keys.length) {
    return { answer: null, citations: [], latencyMs, status: "none" } satisfies ReplyHint;
  }

  return {
    answer,
    citations,
    latencyMs,
    status: "answered",
  } satisfies ReplyHint;
});
