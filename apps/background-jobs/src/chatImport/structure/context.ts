import type { ChatMessage, MessageSource } from "@reintersect/chat-structuring/contract";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type { LoadedCard } from "#circleChat/load/cards";
import type { DescribableMessageRow } from "#circleChat/load/messages";
import type { CircleScope, PlacementPass, StructuringMessage } from "#circleChat/types";
import { byCreatedAt, SMALLTALK } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashSet, Order, pipe } from "effect";
import { STRUCTURE_CARD_LOOKAHEAD, STRUCTURE_STREAM_WINDOW } from "#chatImport/structure/constants";
import { CARD_LAST_MESSAGES, DORMANT_SEARCH_LIMIT, LIVE_CARD_WINDOW } from "#circleChat/constants";
import { candidateCards, withCardExtras } from "#circleChat/load/candidates";
import {
  CARD_SELECT,
  loadCardReferences,
  loadCardsById,
  toConversationCard,
} from "#circleChat/load/cards";
import { anchorsOf, labelsOf, loadLoggedConfidence } from "#circleChat/load/labels";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { loadPeople, loadStatusSet, referencedPeople } from "#circleChat/load/people";
import { DormantCardSearch, dormantQueries } from "#circleChat/load/retrieval";
import { loadLookaheadRows, loadStreamRows } from "#circleChat/load/rows";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const rowsByCreatedAt = Order.mapInput(byCreatedAt, ({ message }: StructuringMessage) => message);

const dedupeById = (rows: ReadonlyArray<StructuringMessage>) =>
  Array.dedupeWith(rows, (left, right) => left.message.id === right.message.id);

const earlier = (left: string, right: string) => (left < right ? left : right);

const QUIET_STATUS = "quiet";

const AWAKE_STATUS = "discussing";

const asOf = (loaded: LoadedCard, atMs: number): LoadedCard => {
  const at = new Date(atMs).toISOString();

  return {
    createdAtMs: Math.min(loaded.createdAtMs, atMs),
    card: {
      ...loaded.card,
      lastActivityAt: earlier(loaded.card.lastActivityAt ?? at, at),
      createdAt: earlier(loaded.card.createdAt ?? at, at),
    },
  };
};

const awakeAsOf = (loaded: LoadedCard, atMs: number): LoadedCard => {
  const dated = asOf(loaded, atMs);

  return dated.card.status === QUIET_STATUS
    ? { ...dated, card: { ...dated.card, status: AWAKE_STATUS } }
    : dated;
};

interface CardsAroundOptions {
  readonly teamId: string;
  readonly since: Date;
  readonly startedBy: Date;
  readonly labelled: ReadonlyArray<string>;
}

const loadCardsAround = Effect.fn("chatImport.structure.loadCardsAround")(function* ({
  teamId,
  since,
  startedBy,
  labelled,
}: CardsAroundOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.conversationCard.findMany({
    where: {
      teamId,
      post: { mergedIntoPostId: null },
      OR: [
        { lastMessageAt: { gte: since }, post: { createdAt: { lte: startedBy } } },
        { id: { in: Array.dedupe(labelled) } },
      ],
    },
    select: CARD_SELECT,
  });

  return Array.map(rows, toConversationCard);
});

const loadCardMessagesBy = Effect.fn("chatImport.structure.loadCardMessagesBy")(function* (
  postId: string,
  by: Date,
) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: { ...PUBLISHED_COMMENT, postId, createdAt: { lte: by } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: CARD_LAST_MESSAGES,
    select: STRUCTURING_MESSAGE_SELECT,
  });

  return Array.reverse(rows);
});

export interface LoadBackfillContextOptions {
  readonly circle: CircleScope;
  readonly requestKey: string;
  readonly pass: PlacementPass;
  readonly targets: Array.NonEmptyReadonlyArray<StructuringMessage>;
  readonly sources: HashSet.HashSet<MessageSource>;
}

export const loadBackfillContext = Effect.fn("chatImport.structure.loadContext")(function* ({
  circle: { teamId },
  requestKey,
  pass,
  targets,
  sources,
}: LoadBackfillContextOptions) {
  const search = yield* DormantCardSearch;

  const allowed = ({ message }: StructuringMessage) => HashSet.has(sources, message.source);
  const firstAtMs = Date.parse(Array.headNonEmpty(targets).message.createdAt);
  const lastAtMs = Date.parse(Array.lastNonEmpty(targets).message.createdAt);
  const lookahead = new Date(lastAtMs + Duration.toMillis(STRUCTURE_CARD_LOOKAHEAD));
  const through = new Date(lastAtMs);
  const loadFollowing = Effect.if(pass === "recheck", {
    onTrue: () => loadLookaheadRows({ teamId, through }),
    onFalse: () => Effect.succeed(Array.empty<DescribableMessageRow>()),
  });
  const [streamRows, followingRows] = yield* Effect.all(
    [loadStreamRows({ teamId, through, streamWindow: STRUCTURE_STREAM_WINDOW }), loadFollowing],
    { concurrency: 2 },
  );
  const following = Array.filter(Array.map(followingRows, toStructuringMessage), allowed);
  const stream = Array.sort(
    dedupeById([...Array.filter(Array.map(streamRows, toStructuringMessage), allowed), ...targets]),
    rowsByCreatedAt,
  );
  const windowRows = [...stream, ...following];
  const logged = yield* loadLoggedConfidence(Array.map(windowRows, ({ message }) => message.id));
  const targetIds = HashSet.fromIterable(Array.map(targets, ({ message }) => message.id));
  const isStructured = ({ message, filing, postId }: StructuringMessage) =>
    !HashSet.has(targetIds, message.id) &&
    (filing !== "machine" || postId !== null || logged.has(message.id));
  const structured = Array.filter(stream, isStructured);
  const labels = labelsOf([...structured, ...Array.filter(following, isStructured)], logged);
  const targetMessages = Array.map(targets, ({ message }) => message);
  const labelled = pipe(
    Array.fromIterable(labels.values()),
    Array.map(({ conversation }) => conversation),
    Array.filter((conversation) => conversation !== SMALLTALK),
  );
  const [around, hits] = yield* Effect.all(
    [
      loadCardsAround({
        teamId,
        since: new Date(firstAtMs - Duration.toMillis(LIVE_CARD_WINDOW)),
        startedBy: lookahead,
        labelled,
      }),
      search.search({
        teamId,
        queries: dormantQueries(targetMessages),
        limit: DORMANT_SEARCH_LIMIT,
      }),
    ],
    { concurrency: 2 },
  );
  const dormant = yield* loadCardsById({ teamId, ids: Array.map(hits, ({ postId }) => postId) });
  const cards = candidateCards({
    targets: targetMessages,
    live: Array.map(around, (card) => awakeAsOf(card, lastAtMs)),
    dormant: Array.map(dormant, (card) => asOf(card, lastAtMs)),
    hits,
  });
  const cardIds = Array.map(cards, ({ id }) => id);
  const [references, lastRows] = yield* Effect.all(
    [
      loadCardReferences(cardIds),
      Effect.forEach(cardIds, (id) => loadCardMessagesBy(id, lookahead), { concurrency: 5 }),
    ],
    { concurrency: 2 },
  );
  const lastMessages = new Map(
    Array.zipWith(cardIds, lastRows, (id, rows): readonly [string, ReadonlyArray<ChatMessage>] => [
      id,
      Array.map(
        Array.filter(Array.map(rows, toStructuringMessage), allowed),
        ({ message }) => message,
      ),
    ]),
  );
  const candidates = withCardExtras(cards, { references, lastMessages });
  const lastMessageRows = Array.flatMap(lastRows, (rows) => Array.map(rows, toStructuringMessage));
  const [people, statuses] = yield* Effect.all(
    [
      loadPeople({
        rows: [...windowRows, ...lastMessageRows],
        ids: referencedPeople({
          messages: Array.map(windowRows, ({ message }) => message),
          cards: candidates,
        }),
      }),
      loadStatusSet(teamId),
    ],
    { concurrency: 2 },
  );
  const request: PlacementRequest = {
    scriptId: teamId,
    circleId: teamId,
    batchId: requestKey,
    pass,
    atMs: lastAtMs,
    targets: targetMessages,
    stream: Array.map(stream, ({ message }) => message),
    lookahead: Array.map(following, ({ message }) => message),
    cards: candidates,
    labels,
    anchors: anchorsOf(structured),
  };
  const privacy = Array.some(
    [
      ...Array.map(windowRows, ({ message }) => message),
      ...Array.flatMap(candidates, ({ lastMessages: recent }) => recent),
    ],
    ({ source }) => source !== "native",
  );

  return { request, people, statuses, privacy };
});
