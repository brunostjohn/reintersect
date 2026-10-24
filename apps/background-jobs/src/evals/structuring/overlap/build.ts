import type { ConversationCard } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { CircleScope } from "#circleChat/types";
import type { ConversationAtOptions } from "#evals/structuring/cardTasks/conversation";
import type { BuiltOverlapPair, OverlapPair } from "#evals/structuring/overlap/types";
import { corpusById } from "@reintersect/chat-structuring/corpus";
import { scriptMessages, timestampAt } from "@reintersect/chat-structuring/script";
import { Array, Either, Option, pipe } from "effect";
import {
  OVERLAP_SOURCE_MIN_MESSAGES,
  OVERLAP_SOURCE_MIN_PEOPLE,
  overlapCircleReason,
} from "#circleChat/overlap/source";
import { sameTopicPrompt } from "#circleChat/proactive/prompts";
import {
  cardFor,
  conversationMessagesAt,
  goldTitleOf,
  nonEmptyMessages,
  peopleOf,
} from "#evals/structuring/cardTasks/conversation";
import { check } from "#evals/structuring/lanes/shared";
import { OVERLAP_PRIVATE_CIRCLES } from "#evals/structuring/overlap/pairs";

const EVAL_LEVEL = "medium";

const isPrivateCircle = (script: ChatScript, circleId: string) =>
  Option.exists(Option.fromNullable(OVERLAP_PRIVATE_CIRCLES[script.id]), (privateIds) =>
    Array.contains(privateIds, circleId),
  );

const scopeOf = (script: ChatScript, conversation: string) =>
  Option.map(
    Array.findFirst(script.conversations, ({ key }) => key === conversation),
    ({ circleId }): CircleScope => ({
      teamId: circleId,
      organizationId: script.id,
      kind: "chat",
      visibility: isPrivateCircle(script, circleId) ? "private" : "public",
      external: false,
      connected: false,
      level: EVAL_LEVEL,
    }),
  );

const latestStatus = ({ script, conversation, atMs }: ConversationAtOptions) =>
  Array.findLast(
    script.expectations.status,
    (status) => status.conversation === conversation && status.atMs <= atMs,
  );

const cardAt = (options: ConversationAtOptions) =>
  Option.map(nonEmptyMessages(conversationMessagesAt(options)), (messages): ConversationCard => {
    const card = cardFor({
      id: options.conversation,
      title: Option.getOrElse(
        goldTitleOf(options.script, options.conversation),
        () => options.conversation,
      ),
      messages,
    });
    const status = latestStatus(options);

    return {
      ...card,
      line: pipe(
        status,
        Option.flatMap(({ line }) => Option.fromNullable(line)),
        Option.getOrElse(() => card.line),
      ),
      status: Option.getOrElse(
        Option.map(status, ({ phase }) => phase),
        () => card.status,
      ),
      createdAt: Array.headNonEmpty(messages).createdAt,
    };
  });

const thickEnough = ({ participants, messageCount }: ConversationCard) =>
  participants.length >= OVERLAP_SOURCE_MIN_PEOPLE && messageCount >= OVERLAP_SOURCE_MIN_MESSAGES;

export const buildOverlapPair = (
  pair: OverlapPair,
): Either.Either<BuiltOverlapPair, ReadonlyArray<string>> => {
  const labelled = (found: ReadonlyArray<string>) =>
    Array.map(found, (issue) => `${pair.id}: ${issue}`);
  const script = corpusById(pair.scriptId);

  if (Option.isNone(script)) return Either.left(labelled([`unknown script ${pair.scriptId}`]));

  const at = Array.findFirst(scriptMessages(script.value), ({ id }) => id === pair.at);

  if (Option.isNone(at)) return Either.left(labelled([`unknown message ${pair.at}`]));

  const sideAt = (conversation: string) => ({
    scope: scopeOf(script.value, conversation),
    card: cardAt({ script: script.value, conversation, atMs: at.value.atMs }),
  });
  const sides = Option.all({
    source: Option.all(sideAt(pair.source)),
    candidate: Option.all(sideAt(pair.candidate)),
  });

  if (Option.isNone(sides)) {
    return Either.left(labelled([`a side is unknown or has no messages at ${pair.at}`]));
  }

  const { source, candidate } = sides.value;
  const gate = Option.orElse(overlapCircleReason(source.scope), () =>
    overlapCircleReason(candidate.scope),
  );
  const issues = [
    ...check(
      source.scope.teamId !== candidate.scope.teamId,
      "both sides live in one circle, and the lane only pairs different circles",
    ),
    ...check(
      Option.isSome(gate) || thickEnough(source.card),
      `the source has fewer than ${OVERLAP_SOURCE_MIN_MESSAGES} messages or ${OVERLAP_SOURCE_MIN_PEOPLE} people, so the lane would skip it`,
    ),
  ];

  if (Array.isNonEmptyReadonlyArray(issues)) return Either.left(labelled(issues));

  const input = { a: source.card, b: candidate.card };

  return Either.right({
    pair,
    gate,
    input,
    prompt: sameTopicPrompt({
      input,
      people: peopleOf(script.value),
      at: timestampAt(script.value, at.value.atMs),
    }),
  });
};
