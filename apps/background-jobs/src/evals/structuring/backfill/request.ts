import type { ChatMessage, ConversationCard } from "@reintersect/chat-structuring/contract";
import type {
  CircleScript,
  LabelEntry,
  PlacementRequest,
  Retriever,
} from "@reintersect/chat-structuring/simulate";
import type { LoadedCard } from "#circleChat/load/cards";
import type { BackfillPass } from "#evals/structuring/backfill/types";
import { CANDIDATE_CARDS_MAX, SMALLTALK } from "@reintersect/chat-structuring/contract";
import { assembleCandidates } from "@reintersect/chat-structuring/scorer";
import { buildCards, conversationOf, requestLabels } from "@reintersect/chat-structuring/simulate";
import { Array, Duration, HashSet, Option, pipe } from "effect";
import { STRUCTURE_CARD_LOOKAHEAD } from "#chatImport/structure/constants";
import { CARD_LAST_MESSAGES, LIVE_CARD_WINDOW, LOOKAHEAD_LIMIT } from "#circleChat/constants";
import { orderLive } from "#circleChat/load/candidates";
import { createdAtMs, oldestFirst } from "#evals/structuring/backfill/batches";

const earlier = (left: string, right: string) => (left < right ? left : right);

const asOf = (card: ConversationCard, atMs: number): LoadedCard => {
  const at = new Date(atMs).toISOString();
  const createdAt = earlier(card.createdAt ?? at, at);

  return {
    createdAtMs: Date.parse(createdAt),
    card: { ...card, lastActivityAt: earlier(card.lastActivityAt, at), createdAt },
  };
};

interface FiledCardsOptions {
  readonly circle: CircleScript;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly titles: ReadonlyMap<string, string>;
  readonly lastAtMs: number;
  readonly lookaheadAtMs: number;
}

const filedCards = ({
  circle,
  messages,
  labels,
  titles,
  lastAtMs,
  lookaheadAtMs,
}: FiledCardsOptions) => {
  const { live, dormant } = buildCards({
    messages,
    labels,
    acts: circle.acts,
    nowMs: lastAtMs,
    liveWindow: LIVE_CARD_WINDOW,
  });
  const shown = Array.filter(messages, (message) => createdAtMs(message) <= lookaheadAtMs);

  return Array.map(
    [...live, ...dormant],
    (card): ConversationCard => ({
      ...card,
      title: titles.get(card.id) ?? card.title,
      lastMessages: Array.takeRight(
        Array.filter(shown, ({ id }) => Option.contains(conversationOf(labels, id), card.id)),
        CARD_LAST_MESSAGES,
      ),
    }),
  );
};

export interface BackfillRequestOptions {
  readonly circle: CircleScript;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly titles: ReadonlyMap<string, string>;
  readonly retrieve: Retriever;
  readonly streamWindow: number;
  readonly pass: BackfillPass;
  readonly batchId: string;
  readonly targets: Array.NonEmptyReadonlyArray<ChatMessage>;
}

export const backfillRequest = ({
  circle,
  messages,
  labels,
  titles,
  retrieve,
  streamWindow,
  pass,
  batchId,
  targets,
}: BackfillRequestOptions) => {
  const firstAtMs = createdAtMs(Array.headNonEmpty(targets));
  const lastAtMs = createdAtMs(Array.lastNonEmpty(targets));
  const lookaheadAtMs = lastAtMs + Duration.toMillis(STRUCTURE_CARD_LOOKAHEAD);
  const targetIds = HashSet.fromIterable(Array.map(targets, ({ id }) => id));
  const stream = pipe(
    Array.filter(messages, (message) => createdAtMs(message) <= lastAtMs),
    Array.takeRight(streamWindow),
    Array.appendAll(targets),
    Array.dedupeWith((left, right) => left.id === right.id),
    Array.sort(oldestFirst),
  );
  const following =
    pass === "recheck"
      ? Array.take(
          Array.filter(messages, (message) => createdAtMs(message) > lastAtMs),
          LOOKAHEAD_LIMIT,
        )
      : [];
  const structured = new Map(
    Array.filterMap([...stream, ...following], ({ id }) =>
      pipe(
        Option.fromNullable(labels.get(id)),
        Option.filter(() => !HashSet.has(targetIds, id)),
        Option.map((entry) => [id, entry] as const),
      ),
    ),
  );
  const windowLabels = requestLabels(structured);
  const labelled = HashSet.fromIterable(
    Array.filter(
      Array.map(Array.fromIterable(windowLabels.values()), ({ conversation }) => conversation),
      (conversation) => conversation !== SMALLTALK,
    ),
  );
  const [dormantCards, liveCards] = Array.partition(
    filedCards({ circle, messages, labels, titles, lastAtMs, lookaheadAtMs }),
    (card) =>
      HashSet.has(labelled, card.id) ||
      (Date.parse(card.lastActivityAt) >= firstAtMs - Duration.toMillis(LIVE_CARD_WINDOW) &&
        Date.parse(card.createdAt ?? card.lastActivityAt) <= lookaheadAtMs),
  );
  const live = Array.map(liveCards, (card) => asOf(card, lastAtMs));
  const dormant = Array.map(dormantCards, (card) => asOf(card, lastAtMs).card);
  const retrieved = retrieve({ targets, live: Array.map(live, ({ card }) => card), dormant });
  const request: PlacementRequest = {
    scriptId: circle.script.id,
    circleId: circle.circleId,
    batchId,
    pass,
    atMs: lastAtMs,
    targets,
    stream,
    lookahead: following,
    cards: assembleCandidates({
      live: orderLive(live, CANDIDATE_CARDS_MAX - retrieved.length),
      retrieved,
    }),
    labels: windowLabels,
    anchors: new Map(),
  };

  return { request, dormant };
};
