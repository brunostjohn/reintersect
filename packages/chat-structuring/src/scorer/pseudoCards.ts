import type { ChatMessage } from "#contract/index";
import type { TargetContext } from "./features.ts";
import type { CardCandidate, InBatchCandidate, NewCandidate, SmalltalkCandidate } from "./types.ts";
import { Array, Duration, HashSet, Option, pipe } from "effect";
import { hasAct, isReactionOnly, wordsOf } from "#acts/index";
import { NEW_CONVERSATION, newConversationRef, SMALLTALK } from "#contract/index";
import { halfLifeDecay } from "./features.ts";

export const IN_BATCH_HALF_LIFE = Duration.seconds(60);

export const PREVIOUS_SMALLTALK_WINDOW = Duration.minutes(2);

const LENGTH_SATURATION_WORDS = 20;

const SHORT_WORDS = 3;

const flag = (value: boolean) => (value ? 1 : 0);

export interface InBatchOptions {
  readonly target: TargetContext;
  readonly earlier: ChatMessage;
  readonly position: number;
}

export const inBatchCandidate = ({
  target,
  earlier,
  position,
}: InBatchOptions): InBatchCandidate => {
  const { message, similarity } = target;

  return {
    _tag: "InBatch",
    key: newConversationRef(position),
    position,
    features: {
      simTarget: Math.min(1, Math.max(0, similarity.message(message, earlier))),
      gapDecay: halfLifeDecay(
        Date.parse(message.createdAt) - Date.parse(earlier.createdAt),
        IN_BATCH_HALF_LIFE,
      ),
      sameAuthor: flag(earlier.authorId === message.authorId),
      replyTo: flag(message.replyToId === earlier.id),
      addressed: flag(
        Array.contains(earlier.mentions, message.authorId) ||
          Array.contains(message.mentions, earlier.authorId),
      ),
    },
  };
};

export interface NewCandidateOptions {
  readonly target: TargetContext;
  readonly cards: ReadonlyArray<CardCandidate>;
  readonly knownReferences: ReadonlyArray<string>;
  readonly earlierTargets: number;
}

export const newCandidate = ({
  target,
  cards,
  knownReferences,
  earlierTargets,
}: NewCandidateOptions): NewCandidate => {
  const { message, acts } = target;
  const references = HashSet.fromIterable(knownReferences);

  return {
    _tag: "New",
    key: NEW_CONVERSATION,
    features: {
      maxSim: Array.reduce(cards, 0, (top, { features }) => Math.max(top, features.simCard)),
      question: flag(hasAct(acts, "question")),
      proposal: flag(hasAct(acts, "proposal") || hasAct(acts, "request")),
      newReference: flag(Array.some(message.references, (key) => !HashSet.has(references, key))),
      length: Math.min(1, wordsOf(message.text).length / LENGTH_SATURATION_WORDS),
      noCards: flag(cards.length === 0 && earlierTargets === 0),
    },
  };
};

const WORK_ACTS = [
  "question",
  "proposal",
  "request",
  "commitment",
  "completion",
  "status_update",
  "disagreement",
] as const;

const previousSmalltalk = ({ message, context }: TargetContext) =>
  pipe(
    Array.last(context.recent),
    Option.filter(
      (previous) =>
        Date.parse(message.createdAt) - Date.parse(previous.createdAt) <=
        Duration.toMillis(PREVIOUS_SMALLTALK_WINDOW),
    ),
    Option.exists(({ id }) => context.labels.get(id)?.conversation === SMALLTALK),
  );

export const smalltalkCandidate = (target: TargetContext): SmalltalkCandidate => {
  const { message, acts } = target;
  const reaction = isReactionOnly(message);
  const smalltalk = hasAct(acts, "smalltalk");

  return {
    _tag: "Smalltalk",
    key: SMALLTALK,
    features: {
      smalltalkAct: flag(smalltalk),
      reactionOnly: flag(reaction && message.replyToId === undefined),
      short: flag(!reaction && wordsOf(message.text).length <= SHORT_WORDS),
      workAct: flag(!smalltalk && Array.some(WORK_ACTS, (act) => hasAct(acts, act))),
      prevSmalltalk: flag(previousSmalltalk(target)),
    },
  };
};
