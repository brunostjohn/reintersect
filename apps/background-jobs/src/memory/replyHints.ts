import type { RetrievedMemory } from "@reintersect/agent-memory";
import type { PostReplyHintCitation, PostReplyHintStatus } from "@reintersect/effect/schema";
import type { GenerationObservability } from "#ai/generationObservability";
import {
  buildReplyHintPrompt,
  isAnswerDeclined,
  parseAnswerCitations,
  REPLY_HINT_PROMPT_VERSION,
} from "@reintersect/agent-memory/prompts";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl, replyQuestionParts } from "@reintersect/effect/utils";
import { Array, Duration, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { generateText, type ReasoningEffort } from "#ai";
import { customEmojiForTexts } from "#emoji/legendForTexts";

export const REPLY_HINT_MODEL = "openai/gpt-5.6-luna";

const REPLY_HINT_REASONING: ReasoningEffort = "minimal";

const REPLY_HINT_TIMEOUT = Duration.seconds(5);

const REPLY_HINT_PROMPT_NAME = "reply-hint";

const MILLIS_PER_SECOND = 1000;

const GROUNDING_MIN_TOKEN_LENGTH = 3;

const GROUNDING_PLURAL_MIN_LENGTH = 4;

const NON_WORD = /[^\p{L}\p{N}]+/gu;

const REPLY_HINT_STOPWORDS = HashSet.make(
  "about",
  "after",
  "again",
  "all",
  "already",
  "also",
  "and",
  "any",
  "anyone",
  "are",
  "around",
  "been",
  "before",
  "being",
  "but",
  "can",
  "could",
  "did",
  "does",
  "doing",
  "done",
  "for",
  "from",
  "get",
  "got",
  "had",
  "has",
  "have",
  "here",
  "how",
  "idea",
  "into",
  "its",
  "just",
  "know",
  "like",
  "make",
  "more",
  "most",
  "much",
  "need",
  "not",
  "now",
  "one",
  "only",
  "our",
  "out",
  "over",
  "should",
  "some",
  "still",
  "such",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "would",
  "yet",
  "you",
  "your",
);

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

interface ReplyHintDecisionsOptions {
  readonly memoryIds: ReadonlyArray<string>;
  readonly teamId: string;
}

const replyHintDecisions = Effect.fn("memory.replyHint.decisions")(function* ({
  memoryIds,
  teamId,
}: ReplyHintDecisionsOptions) {
  const db = yield* PrismaService;

  if (memoryIds.length === 0) return HashMap.empty<string, ReplyHintDecision>();

  const rows = yield* db.agentMemoryProvenance.findMany({
    where: { memoryId: { in: [...memoryIds] }, decisionId: { not: null }, post: { teamId } },
    select: {
      memoryId: true,
      decisionId: true,
      postId: true,
      decision: { select: { titleText: true } },
      post: { select: { team: { select: { slug: true } } } },
    },
  });

  return HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      pipe(
        Option.all({
          decision: Option.fromNullable(row.decision),
          decisionId: Option.fromNullable(row.decisionId),
          post: Option.fromNullable(row.post),
          postId: Option.fromNullable(row.postId),
        }),
        Option.map(
          ({ decision, decisionId, post, postId }) =>
            [
              row.memoryId,
              {
                decisionId,
                postId,
                teamSlug: post.team.slug,
                title: decision.titleText,
              } satisfies ReplyHintDecision,
            ] as const,
        ),
      ),
    ),
  );
});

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
    Effect.timeout(REPLY_HINT_TIMEOUT),
    Effect.tapError((error) => Effect.logWarning("The reply hint generation failed", error)),
    Effect.map(({ text }) => text),
    Effect.option,
  ),
);

const stemToken = (token: string) =>
  token.length >= GROUNDING_PLURAL_MIN_LENGTH && token.endsWith("s") ? token.slice(0, -1) : token;

const tokens = (text: string, keep: (token: string) => boolean) =>
  pipe(
    text.toLowerCase().split(NON_WORD),
    Array.filter((token) => token.length >= GROUNDING_MIN_TOKEN_LENGTH && keep(token)),
    Array.map(stemToken),
  );

const memoryTokens = (text: string) => tokens(text, () => true);

const askedTokens = (text: string) =>
  tokens(text, (token) => !HashSet.has(REPLY_HINT_STOPWORDS, token));

export interface GroundedReplyMemoriesOptions {
  readonly memories: ReadonlyArray<RetrievedMemory>;
  readonly question: string;
}

export const groundedReplyMemories = ({ memories, question }: GroundedReplyMemoriesOptions) => {
  const { body, names } = replyQuestionParts(question);
  const named = HashSet.fromIterable(memoryTokens(names.join(" ")));
  const asked = pipe(
    askedTokens(body),
    Array.filter((token) => !HashSet.has(named, token)),
    HashSet.fromIterable,
  );

  if (HashSet.size(asked) === 0) return Array.empty<RetrievedMemory>();

  return Array.filter(memories, ({ text }) =>
    Array.some(memoryTokens(text), (token) => HashSet.has(asked, token)),
  );
};

export interface BuildReplyHintOptions {
  readonly memories: ReadonlyArray<RetrievedMemory>;
  readonly orgId: string;
  readonly question: string;
  readonly teamId: string;
}

export const buildReplyHint = Effect.fn("memory.replyHint.build")(function* ({
  memories,
  orgId,
  question,
  teamId,
}: BuildReplyHintOptions) {
  const grounded = groundedReplyMemories({ memories, question });

  if (Array.isEmptyReadonlyArray(grounded)) {
    return { answer: null, citations: [], latencyMs: 0, status: "none" } satisfies ReplyHint;
  }

  const customEmoji = yield* customEmojiForTexts({
    orgId,
    texts: [question, ...Array.map(grounded, ({ text }) => text)],
  });
  const prompt = buildReplyHintPrompt({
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

  const decisions = yield* replyHintDecisions({ memoryIds: grounded.map(({ id }) => id), teamId });

  return {
    answer,
    citations: replyHintCitations({ decisions, keys, memories: grounded }),
    latencyMs,
    status: "answered",
  } satisfies ReplyHint;
});
