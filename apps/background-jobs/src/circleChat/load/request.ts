import type { ChatMessage, MessageSource } from "@reintersect/chat-structuring/contract";
import type { PlacementRequest } from "@reintersect/chat-structuring/simulate";
import type {
  CircleScope,
  PlacementPass,
  StructuringMessage,
  StructuringPass,
} from "#circleChat/types";
import { byCreatedAt, SMALLTALK } from "@reintersect/chat-structuring/contract";
import { Array, Duration, Effect, HashSet, Option, Order, pipe } from "effect";
import { CARD_LAST_MESSAGES, DORMANT_SEARCH_LIMIT, LIVE_CARD_WINDOW } from "#circleChat/constants";
import { candidateCards, withCardExtras } from "./candidates.ts";
import { loadCardReferences, loadCardsById, loadLiveCards, loadWaitingCardIds } from "./cards.ts";
import { anchorsOf, labelsOf, loadLoggedConfidence } from "./labels.ts";
import { toStructuringMessage } from "./messages.ts";
import { loadPeople, loadStatusSet, referencedPeople } from "./people.ts";
import { DormantCardSearch, dormantQueries } from "./retrieval.ts";
import { loadCardMessageRows, loadLookaheadRows, loadStreamRows, loadTargetRows } from "./rows.ts";

export interface LoadTargetsOptions {
  readonly circle: CircleScope;
  readonly requestKey: string;
  readonly pass: PlacementPass;
  readonly targetIds: ReadonlyArray<string>;
  readonly nowMs: number;
  readonly sources: HashSet.HashSet<MessageSource>;
}

const allowedBy =
  (sources: HashSet.HashSet<MessageSource>) =>
  ({ message }: StructuringMessage) =>
    HashSet.has(sources, message.source);

export const loadTargets = Effect.fn("circleChat.load.targets")(function* (
  options: LoadTargetsOptions,
) {
  const { rows, remaining } = yield* loadTargetRows({
    teamId: options.circle.teamId,
    requestKey: options.requestKey,
    pass: options.pass,
    targetIds: options.targetIds,
    nowMs: options.nowMs,
  });
  const [excluded, targets] = Array.partition(
    Array.map(rows, toStructuringMessage),
    allowedBy(options.sources),
  );

  return { targets, excluded, remaining };
});

const dedupeById = (rows: ReadonlyArray<StructuringMessage>) =>
  Array.dedupeWith(rows, (left, right) => left.message.id === right.message.id);

const rowsByCreatedAt = Order.mapInput(byCreatedAt, ({ message }: StructuringMessage) => message);

const CARD_MESSAGE_CONCURRENCY = 10;

export interface LoadContextOptions extends Omit<LoadTargetsOptions, "pass"> {
  readonly pass: StructuringPass;
  readonly targets: Array.NonEmptyReadonlyArray<StructuringMessage>;
}

export const loadContext = Effect.fn("circleChat.load.context")(function* (
  options: LoadContextOptions,
) {
  const search = yield* DormantCardSearch;

  const {
    circle: { teamId },
    targets,
    pass,
    nowMs,
  } = options;
  const allowed = allowedBy(options.sources);
  const through = new Date(Date.parse(Array.lastNonEmpty(targets).message.createdAt));
  const loadLookahead = Effect.if(pass === "recheck", {
    onTrue: () => loadLookaheadRows({ teamId, through }),
    onFalse: () => Effect.succeed([]),
  });
  const targetMessages = Array.map(targets, ({ message }) => message);
  const [streamRows, lookaheadRows, hits, waiting, statuses] = yield* Effect.all(
    [
      loadStreamRows({ teamId, through }),
      loadLookahead,
      search.search({
        teamId,
        queries: dormantQueries(targetMessages),
        limit: DORMANT_SEARCH_LIMIT,
      }),
      loadWaitingCardIds({
        teamId,
        memberIds: Array.filterMap(targets, ({ member }) =>
          Option.map(member, ({ memberId }) => memberId),
        ),
      }),
      loadStatusSet(teamId),
    ],
    { concurrency: "unbounded" },
  );
  const stream = Array.sort(
    dedupeById([...Array.filter(Array.map(streamRows, toStructuringMessage), allowed), ...targets]),
    rowsByCreatedAt,
  );
  const lookahead = Array.filter(Array.map(lookaheadRows, toStructuringMessage), allowed);
  const windowRows = [...stream, ...lookahead];
  const logged = yield* loadLoggedConfidence(Array.map(windowRows, ({ message }) => message.id));
  const labels = labelsOf(windowRows, logged);
  const labelled = pipe(
    Array.fromIterable(labels.values()),
    Array.map(({ conversation }) => conversation),
    Array.filter((conversation) => conversation !== SMALLTALK),
  );
  const [live, dormant] = yield* Effect.all(
    [
      loadLiveCards({
        teamId,
        since: new Date(nowMs - Duration.toMillis(LIVE_CARD_WINDOW)),
        labelled,
      }),
      loadCardsById({
        teamId,
        ids: [...Array.map(hits, ({ postId }) => postId), ...waiting],
      }),
    ],
    { concurrency: 2 },
  );
  const cards = candidateCards({ targets: targetMessages, live, dormant, hits });
  const cardIds = Array.map(cards, ({ id }) => id);
  const [references, lastRows] = yield* Effect.all(
    [
      loadCardReferences(cardIds),
      Effect.forEach(cardIds, (id) => loadCardMessageRows(id, CARD_LAST_MESSAGES), {
        concurrency: CARD_MESSAGE_CONCURRENCY,
      }),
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
  const people = yield* loadPeople({
    rows: [...windowRows, ...lastMessageRows],
    ids: referencedPeople({
      messages: Array.map(windowRows, ({ message }) => message),
      cards: candidates,
    }),
  });
  const request: PlacementRequest = {
    scriptId: teamId,
    circleId: teamId,
    batchId: options.requestKey,
    pass,
    atMs: nowMs,
    targets: targetMessages,
    stream: Array.map(stream, ({ message }) => message),
    lookahead: Array.map(lookahead, ({ message }) => message),
    cards: candidates,
    labels,
    anchors: anchorsOf(stream),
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
