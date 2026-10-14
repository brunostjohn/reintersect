import type { CandidateCard, ChatMessage, ConversationCard } from "#contract/index";
import { Array, Duration, Option, Order, pipe } from "effect";
import { CANDIDATE_CARDS_MAX, RETRIEVED_CARDS_MAX } from "#contract/index";

export const RETRIEVAL_BOOSTS = {
  participant: 0.1,
  openQuestion: 0.25,
  waitingOn: 0.25,
  lastSpeaker: 0.2,
  recency: 0.15,
} as const;

export const RETRIEVAL_RECENCY_HALF_LIFE = Duration.hours(24);

export interface RetrieveDormantOptions {
  readonly targets: ReadonlyArray<ChatMessage>;
  readonly dormant: ReadonlyArray<ConversationCard>;
  readonly similarity: (message: ChatMessage, card: ConversationCard) => number;
  readonly limit?: number;
}

interface Ranked {
  readonly card: ConversationCard;
  readonly score: number;
}

const byRank = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ score }: Ranked) => score)),
  Order.combine(
    Order.reverse(Order.mapInput(Order.string, ({ card }: Ranked) => card.lastActivityAt)),
    Order.mapInput(Order.string, ({ card }: Ranked) => card.id),
  ),
);

const latestBy =
  <A>(at: (item: A) => string) =>
  (items: ReadonlyArray<A>) =>
    Array.reduce(items, Option.none<A>(), (latest, item) =>
      Option.match(latest, {
        onNone: () => Option.some(item),
        onSome: (current) =>
          Date.parse(at(item)) >= Date.parse(at(current)) ? Option.some(item) : latest,
      }),
    );

const latestMessage = latestBy(({ createdAt }: ChatMessage) => createdAt);

const latestParticipant = latestBy(
  ({ lastAt }: ConversationCard["participants"][number]) => lastAt,
);

export const spokeLast = (message: ChatMessage, card: ConversationCard) =>
  Option.exists(
    latestMessage(card.lastMessages),
    ({ authorId }) => authorId === message.authorId,
  ) || Option.exists(latestParticipant(card.participants), ({ id }) => id === message.authorId);

export const recencyBoost = (message: ChatMessage, card: ConversationCard) =>
  RETRIEVAL_BOOSTS.recency *
  0.5 **
    (Math.max(0, Date.parse(message.createdAt) - Date.parse(card.lastActivityAt)) /
      Duration.toMillis(RETRIEVAL_RECENCY_HALF_LIFE));

export const retrievalBoost = (message: ChatMessage, card: ConversationCard) =>
  (Array.some(card.participants, ({ id }) => id === message.authorId)
    ? RETRIEVAL_BOOSTS.participant
    : 0) +
  (spokeLast(message, card) ? RETRIEVAL_BOOSTS.lastSpeaker : 0) +
  (Array.some(card.openQuestions, ({ addressedTo }) =>
    Array.contains(addressedTo, message.authorId),
  )
    ? RETRIEVAL_BOOSTS.openQuestion
    : 0) +
  (Array.contains(card.waitingOn, message.authorId) ? RETRIEVAL_BOOSTS.waitingOn : 0);

export const retrieveDormant = ({
  targets,
  dormant,
  similarity,
  limit = RETRIEVED_CARDS_MAX,
}: RetrieveDormantOptions) =>
  pipe(
    dormant,
    Array.map((card) => ({
      card,
      score: Array.reduce(targets, 0, (best, message) => {
        const relevance = similarity(message, card) + retrievalBoost(message, card);

        return relevance > 0 ? Math.max(best, relevance + recencyBoost(message, card)) : best;
      }),
    })),
    Array.filter(({ score }) => score > 0),
    Array.sort(byRank),
    Array.take(limit),
    Array.map(
      ({ card }, rank): CandidateCard => ({
        ...card,
        candidateSource: "retrieved",
        retrievalRank: rank,
      }),
    ),
  );

export interface AssembleCandidatesOptions {
  readonly live: ReadonlyArray<ConversationCard>;
  readonly retrieved: ReadonlyArray<CandidateCard>;
}

export const assembleCandidates = ({ live, retrieved }: AssembleCandidatesOptions) => [
  ...Array.map(
    Array.takeRight(live, CANDIDATE_CARDS_MAX - retrieved.length),
    (card): CandidateCard => ({ ...card, candidateSource: "live" }),
  ),
  ...retrieved,
];
