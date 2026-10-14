import type { ActResult, CandidateCard, ChatMessage } from "#contract/index";
import type { LabelledContext } from "#rules/index";
import type { CardCandidate, SimilarityModel } from "./types.ts";
import { Array, Duration, HashSet, Option, pipe } from "effect";
import { isReactionOnly } from "#acts/index";
import { isAnchorReference, isRelatedReference } from "#contract/index";

export const RECENCY_HALF_LIFE = Duration.minutes(5);

export const SAME_AUTHOR_HALF_LIFE = Duration.minutes(2);

export const AGE_HORIZON = Duration.days(30);

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export const halfLifeDecay = (elapsedMs: number, halfLife: Duration.Duration) =>
  2 ** (-Math.max(0, elapsedMs) / Duration.toMillis(halfLife));

export const logAgeHours = (ageMs: number) =>
  clamp(
    Math.log1p(Math.max(0, ageMs) / 3_600_000) /
      Math.log1p(Duration.toMillis(AGE_HORIZON) / 3_600_000),
  );

export const jaccard = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) => {
  const a = HashSet.fromIterable(left);
  const b = HashSet.fromIterable(right);
  const union = HashSet.size(HashSet.union(a, b));

  return union === 0 ? 0 : HashSet.size(HashSet.intersection(a, b)) / union;
};

export interface TargetContext {
  readonly message: ChatMessage;
  readonly acts: ActResult;
  readonly context: LabelledContext;
  readonly similarity: SimilarityModel;
}

const turnTaking = ({ message, context }: TargetContext, card: CandidateCard) =>
  pipe(
    Array.last(card.lastMessages),
    Option.filter(({ authorId }) => authorId !== message.authorId),
    Option.flatMap((last) => Array.findLastIndex(context.recent, ({ id }) => id === last.id)),
    Option.match({
      onNone: () => 0,
      onSome: (index) => 1 / (context.recent.length - index),
    }),
  );

const sameAuthorPrevious = ({ message, context }: TargetContext, card: CandidateCard) =>
  pipe(
    Array.findLast(context.recent, ({ authorId }) => authorId === message.authorId),
    Option.filter(({ id }) => context.labels.get(id)?.conversation === card.id),
    Option.match({
      onNone: () => 0,
      onSome: (previous) =>
        halfLifeDecay(
          Date.parse(message.createdAt) - Date.parse(previous.createdAt),
          SAME_AUTHOR_HALF_LIFE,
        ),
    }),
  );

const reactsTo = ({ message, context }: TargetContext, card: CandidateCard) => {
  if (!isReactionOnly(message)) return { parent: false, previous: false };
  if (message.replyToId !== undefined) {
    return {
      parent: context.labels.get(message.replyToId)?.conversation === card.id,
      previous: false,
    };
  }

  return {
    parent: false,
    previous: Option.exists(
      Array.last(context.recent),
      ({ id }) => context.labels.get(id)?.conversation === card.id,
    ),
  };
};

const relatesTo = ({ message }: TargetContext, card: CandidateCard) =>
  Array.some(
    Array.filter(message.references, isRelatedReference),
    (key) => Array.contains(card.references, key) || key.endsWith(card.id),
  );

const anchorJaccard = ({ message }: TargetContext, card: CandidateCard) => {
  const anchors = Array.filter(message.references, isAnchorReference);

  return anchors.length === 0
    ? 0
    : jaccard(anchors, Array.filter(card.references, isAnchorReference));
};

const asksAuthor = ({ message }: TargetContext, card: CandidateCard) =>
  Array.some(
    card.openQuestions,
    ({ askedBy, addressedTo }) =>
      askedBy !== message.authorId && Array.contains(addressedTo, message.authorId),
  ) || Array.contains(card.waitingOn, message.authorId);

export const cardCandidate = (target: TargetContext, card: CandidateCard): CardCandidate => {
  const { message, acts, similarity } = target;
  const ageMs = Date.parse(message.createdAt) - Date.parse(card.lastActivityAt);
  const participants = Array.map(card.participants, ({ id }) => id);
  const retrieved = card.candidateSource === "retrieved";
  const reaction = reactsTo(target, card);

  return {
    _tag: "Card",
    key: card.id,
    features: {
      simCard: clamp(similarity.card(message, card)),
      simLast: clamp(similarity.last(message, card)),
      recency: halfLifeDecay(ageMs, RECENCY_HALF_LIFE),
      logAgeHours: logAgeHours(ageMs),
      authorInCard: Array.contains(participants, message.authorId) ? 1 : 0,
      addressesParticipant: Array.some(
        acts.addressedTo,
        (id) => id !== message.authorId && Array.contains(participants, id),
      )
        ? 1
        : 0,
      turnTaking: turnTaking(target, card),
      refJaccard: anchorJaccard(target, card),
      refRelated: relatesTo(target, card) ? 1 : 0,
      sameAuthorPrev: sameAuthorPrevious(target, card),
      reactionParent: reaction.parent ? 1 : 0,
      reactionPrevious: reaction.previous ? 1 : 0,
      openQuestionToAuthor: asksAuthor(target, card) ? 1 : 0,
      lexicalTfidf: clamp(similarity.lexical(message, card)),
      retrieved: retrieved ? 1 : 0,
      retrievalRankInv: retrieved ? 1 / ((card.retrievalRank ?? 0) + 1) : 0,
    },
  };
};
