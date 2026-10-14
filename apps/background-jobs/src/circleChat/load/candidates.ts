import type {
  CandidateCard,
  ChatMessage,
  ConversationCard,
} from "@reintersect/chat-structuring/contract";
import type { LoadedCard } from "./cards.ts";
import type { DormantHit } from "./retrieval.ts";
import { CANDIDATE_CARDS_MAX, RETRIEVED_CARDS_MAX } from "@reintersect/chat-structuring/contract";
import { assembleCandidates, retrieveDormant } from "@reintersect/chat-structuring/scorer";
import { Array, HashSet, Order, pipe } from "effect";
import { CARD_LAST_MESSAGES } from "#circleChat/constants";

const hitKey = (messageId: string, postId: string) => `${messageId}\u0000${postId}`;

const byActivityDescending = Order.reverse(
  Order.mapInput(Order.string, ({ card }: LoadedCard) => card.lastActivityAt),
);

const byCreation = Order.combine(
  Order.mapInput(Order.number, ({ createdAtMs }: LoadedCard) => createdAtMs),
  Order.mapInput(Order.string, ({ card }: LoadedCard) => card.id),
);

const hitScores = (hits: ReadonlyArray<DormantHit>) =>
  Array.reduce(hits, new Map<string, number>(), (scores, { messageId, postId, score }) => {
    const key = hitKey(messageId, postId);

    return new Map([...scores, [key, Math.max(score, scores.get(key) ?? 0)]]);
  });

export interface RankRetrievedOptions {
  readonly targets: ReadonlyArray<ChatMessage>;
  readonly dormant: ReadonlyArray<ConversationCard>;
  readonly hits: ReadonlyArray<DormantHit>;
}

export const rankRetrieved = ({ targets, dormant, hits }: RankRetrievedOptions) => {
  const scores = hitScores(hits);

  return retrieveDormant({
    targets,
    dormant,
    similarity: (message, card) => scores.get(hitKey(message.id, card.id)) ?? 0,
    limit: RETRIEVED_CARDS_MAX,
  });
};

export const orderLive = (live: ReadonlyArray<LoadedCard>, room: number) =>
  pipe(
    Array.sort(live, byActivityDescending),
    Array.take(Math.max(0, room)),
    Array.sort(byCreation),
    Array.map(({ card }) => card),
  );

export interface CandidateCardsOptions {
  readonly targets: ReadonlyArray<ChatMessage>;
  readonly live: ReadonlyArray<LoadedCard>;
  readonly dormant: ReadonlyArray<LoadedCard>;
  readonly hits: ReadonlyArray<DormantHit>;
}

export const candidateCards = ({ targets, live, dormant, hits }: CandidateCardsOptions) => {
  const liveIds = HashSet.fromIterable(Array.map(live, ({ card }) => card.id));
  const retrieved = rankRetrieved({
    targets,
    dormant: pipe(
      dormant,
      Array.filter(({ card }) => !HashSet.has(liveIds, card.id)),
      Array.dedupeWith((left, right) => left.card.id === right.card.id),
      Array.map(({ card }) => card),
    ),
    hits,
  });

  return assembleCandidates({
    live: orderLive(live, CANDIDATE_CARDS_MAX - retrieved.length),
    retrieved,
  });
};

export interface CardExtras {
  readonly references: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly lastMessages: ReadonlyMap<string, ReadonlyArray<ChatMessage>>;
}

export const withCardExtras = (
  cards: ReadonlyArray<CandidateCard>,
  { references, lastMessages }: CardExtras,
) =>
  Array.map(
    cards,
    (card): CandidateCard => ({
      ...card,
      references: references.get(card.id) ?? card.references,
      lastMessages: Array.takeRight(
        lastMessages.get(card.id) ?? card.lastMessages,
        CARD_LAST_MESSAGES,
      ),
    }),
  );
