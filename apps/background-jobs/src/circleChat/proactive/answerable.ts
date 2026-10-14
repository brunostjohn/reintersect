import type { MemoryScope } from "@reintersect/agent-memory";
import type { AnswerableInput, KnowledgeSnippet } from "@reintersect/chat-structuring/contract";
import type { ProactiveCheck, ProactiveContext } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { questionText } from "@reintersect/effect/questionGrammar";
import { PROACTIVE_CITATIONS_MAX } from "@reintersect/zero/mutations";
import { Array, Effect, HashSet, Option } from "effect";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { loadPeople } from "#circleChat/load/people";
import { structuringCtx } from "#circleChat/place/actor";
import { memoryEnabled } from "#memory/flag";
import { publicCircleMemoryScopes } from "#memory/publicCircleScopes";
import { retrieveCircleFirst } from "#memory/retrieveCircleFirst";
import { ruleCheck, runModelCheck, silent, speak } from "./check.ts";
import { ANSWERABLE_DECISION_LIMIT, ANSWERABLE_MEMORY_LIMIT } from "./config.ts";
import {
  AnswerableAnswerSchema,
  answerablePromptParts,
  STRUCTURING_ANSWERABLE_PROMPT_VERSION,
} from "./prompts.ts";

interface LoadKnowledgeOptions {
  readonly context: ProactiveContext;
  readonly question: string;
  readonly subject: { readonly memberId: string; readonly userId: string };
}

const loadKnowledge = Effect.fn("circleChat.proactive.answerable.knowledge")(function* ({
  context,
  question,
  subject,
}: LoadKnowledgeOptions) {
  const db = yield* PrismaService;

  const { organizationId, teamId } = context.circle;
  const circleScope: MemoryScope = { kind: "circle", organizationId, teamId };
  const remembers = yield* memoryEnabled({ organizationId });
  const memoryKnowledge = Effect.if(remembers, {
    onTrue: () =>
      publicCircleMemoryScopes({
        organizationId,
        circleId: teamId,
        connected: context.privacy,
      }).pipe(
        Effect.flatMap((publicScopes) =>
          retrieveCircleFirst({
            entityIndex: false,
            limit: ANSWERABLE_MEMORY_LIMIT,
            query: question,
            ownScopes: context.privacy
              ? [circleScope]
              : [circleScope, { kind: "workspace", organizationId }],
            publicScopes,
            subject: { ...subject, orgId: organizationId },
          }),
        ),
        Effect.map(Array.map(({ id, text }): KnowledgeSnippet => ({ id, kind: "memory", text }))),
      ),
    onFalse: () => Effect.succeed(Array.empty<KnowledgeSnippet>()),
  });
  const [memories, decisions] = yield* Effect.all(
    [
      memoryKnowledge,
      db.teamMessageBoardPostDecision.findMany({
        where: { post: { teamId }, currentForPost: { isNot: null } },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: ANSWERABLE_DECISION_LIMIT,
        select: { id: true, titleText: true, summaryText: true },
      }),
    ],
    { concurrency: 2 },
  );

  return [
    ...memories,
    ...Array.map(
      decisions,
      ({ id, titleText, summaryText }): KnowledgeSnippet => ({
        id,
        kind: "decision",
        text: `${titleText}: ${summaryText}`,
      }),
    ),
  ];
});

interface CitationOptions {
  readonly teamId: string;
  readonly knowledge: ReadonlyArray<KnowledgeSnippet>;
  readonly cited: ReadonlyArray<string>;
}

const memorySourceMessages = Effect.fn("circleChat.proactive.answerable.citations")(function* ({
  teamId,
  knowledge,
  cited,
}: CitationOptions) {
  const db = yield* PrismaService;

  const memoryIds = Array.filterMap(knowledge, ({ id, kind }) =>
    Option.liftPredicate(id, () => kind === "memory" && Array.contains(cited, id)),
  );
  const rows = Array.isNonEmptyReadonlyArray(memoryIds)
    ? yield* db.agentMemoryProvenance.findMany({
        where: { memoryId: { in: memoryIds }, reply: { teamId } },
        orderBy: [{ observedAt: "desc" }, { id: "asc" }],
        select: { replyId: true },
      })
    : [];

  return Array.take(
    Array.dedupe(Array.filterMap(rows, ({ replyId }) => Option.fromNullable(replyId))),
    PROACTIVE_CITATIONS_MAX,
  );
});

export interface CheckAnswerableOptions {
  readonly context: ProactiveContext;
  readonly messageId: string;
}

export const checkAnswerable = Effect.fn("circleChat.proactive.answerable")(function* ({
  context,
  messageId,
}: CheckAnswerableOptions) {
  const db = yield* PrismaService;

  const row = yield* db.teamMessageBoardPostComment.findFirst({
    where: { id: messageId, teamId: context.circle.teamId, postId: context.card.postId },
    select: STRUCTURING_MESSAGE_SELECT,
  });
  const target = Option.map(Option.fromNullable(row), toStructuringMessage);

  if (Option.isNone(target)) return ruleCheck({ messageId }, silent("missing_message"));

  const open = Array.some(context.conversation.openQuestions, (ask) => ask.messageId === messageId);
  const question = questionText(target.value.message.text);

  if (!open) return ruleCheck({ messageId }, silent("answered"));
  if (Option.isNone(question)) return ruleCheck({ messageId }, silent("not_a_question"));

  const subject = yield* structuringCtx({ circle: context.circle, targets: [target.value] });
  const knowledge = yield* loadKnowledge({ context, question: question.value, subject });

  if (!Array.isNonEmptyReadonlyArray(knowledge)) {
    return ruleCheck({ messageId }, silent("no_knowledge"));
  }

  const input: AnswerableInput = { question: target.value.message, knowledge };
  const known = HashSet.fromIterable(Array.map(knowledge, ({ id }) => id));
  const people = yield* loadPeople({ rows: [target.value], ids: [target.value.message.authorId] });
  const check = yield* runModelCheck({
    context,
    task: "answerable",
    input,
    schema: AnswerableAnswerSchema,
    prompt: answerablePromptParts(input, people),
    promptVersion: STRUCTURING_ANSWERABLE_PROMPT_VERSION,
    privacy: target.value.message.source !== "native",
    problems: ({ answerable, answer, citations }) => [
      ...Array.map(
        Array.filter(citations, (id) => !HashSet.has(known, id)),
        (id) => `citation ${id} isn't in the knowledge list`,
      ),
      ...(answerable && (answer.trim() === "" || citations.length === 0)
        ? ["an answerable question needs an answer and at least one citation"]
        : []),
    ],
    verdict: ({ answerable, answer, citations }) =>
      answerable
        ? speak({
            text: answer.trim(),
            decisionId: Array.findFirst(
              knowledge,
              ({ id, kind }) => kind === "decision" && Array.contains(citations, id),
            ).pipe(Option.map(({ id }) => id)),
            relatedPostId: Option.none(),
            citations,
            keys: [],
          })
        : silent("rejected"),
  });

  if (check.verdict._tag === "Silent") return check;

  const sourceMessageIds = yield* memorySourceMessages({
    teamId: context.circle.teamId,
    knowledge,
    cited: check.verdict.speech.citations,
  });

  return {
    ...check,
    verdict: speak({ ...check.verdict.speech, citations: sourceMessageIds }),
  } satisfies ProactiveCheck;
});
