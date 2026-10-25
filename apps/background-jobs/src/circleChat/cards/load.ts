import type {
  ConversationCard,
  ConversationEvent,
  MessageSource,
  StatusSet,
} from "@reintersect/chat-structuring/contract";
import type { AgreementClear, TimedReaction } from "@reintersect/chat-structuring/status";
import type { Prisma } from "@reintersect/database";
import type { CardContext, CardRefreshSkipReason, CardState } from "#circleChat/cards/types";
import type { StructuringMessageRow } from "#circleChat/load/messages";
import type { CircleScope } from "#circleChat/types";
import { DEFAULT_STATUS_SET, isPersonAuthored } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Either, HashSet, Option } from "effect";
import { engagedNow } from "#circleChat/cards/engaged";
import { loadOpenExternalWaits } from "#circleChat/cards/externalWaits";
import { loadLastSettledAsk, loadLastStatusHeard } from "#circleChat/cards/log";
import { CARD_LAST_MESSAGES, CARD_MESSAGE_WINDOW } from "#circleChat/constants";
import {
  CARD_SELECT,
  derivedAsks,
  loadCardReferences,
  toConversationCard,
  withDerivedAsks,
} from "#circleChat/load/cards";
import { reactionEvidenceOf, toStructuringMessage } from "#circleChat/load/messages";
import { loadPeople, loadStatusSet, referencedPeople } from "#circleChat/load/people";
import { loadCardMessageRows } from "#circleChat/load/rows";

const CARD_CONTEXT_SELECT = {
  ...CARD_SELECT,
  titleSource: true,
  phaseSource: true,
  phaseChangedAt: true,
  revision: true,
  agreedMessageId: true,
  agreedAt: true,
  waitingOnRoom: true,
  post: {
    select: {
      ...CARD_SELECT.post.select,
      currentDecision: { select: { id: true, titleText: true, createdAt: true } },
    },
  },
} satisfies Prisma.ConversationCardSelect;

const CARD_REFRESH_SELECT = {
  ...CARD_CONTEXT_SELECT,
  engaged: true,
  statusChanges: {
    where: { toPhase: { notIn: ["agreed", "waiting"] } },
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { createdAt: true, evidenceAt: true },
  },
} satisfies Prisma.ConversationCardSelect;

type CardContextRow = Prisma.ConversationCardGetPayload<{ select: typeof CARD_CONTEXT_SELECT }>;

const stateOf = (row: CardContextRow): CardState => ({
  titleText: row.titleText,
  titleSource: row.titleSource,
  phase: row.phase,
  phaseSource: row.phaseSource,
  phaseChangedAtMs: row.phaseChangedAt.getTime(),
  circleStatusId: row.circleStatusId,
  revision: row.revision,
  agreedMessageId: row.agreedMessageId,
  agreedAtMs: Option.getOrNull(Option.map(Option.fromNullable(row.agreedAt), (at) => at.getTime())),
  lastMessageAtMs: row.lastMessageAt.getTime(),
  createdAtMs: row.createdAt.getTime(),
  decided: row.post.currentDecision !== null,
  waitingOn: Array.filterMap(row.members, ({ memberId, waitingOn }) =>
    Option.liftPredicate(memberId, () => waitingOn),
  ),
  waitingOnRoom: row.waitingOnRoom,
});

const eventsOf = (row: CardContextRow) =>
  Array.filterMap(
    Option.toArray(Option.fromNullable(row.post.currentDecision)),
    ({ id, titleText, createdAt }): Option.Option<ConversationEvent> =>
      Option.map(
        Option.liftPredicate(titleText.trim(), (title) => title !== ""),
        (title) => ({
          kind: "decision",
          state: "published",
          at: createdAt.toISOString(),
          decisionId: id,
          title,
        }),
      ),
  );

const timedReactionsOf = (row: StructuringMessageRow) =>
  Array.zipWith(
    row.reactions,
    reactionEvidenceOf(row),
    ({ emoji }, { atMs, actorId }): TimedReaction => ({ messageId: row.id, emoji, actorId, atMs }),
  );

type StatusEntry = StatusSet["statuses"][number];

const openQuestionsKey = (questions: ConversationCard["openQuestions"]) =>
  Array.join(
    Array.map(
      questions,
      ({ messageId, askedBy, addressedTo }) =>
        `${messageId}:${askedBy}:${Array.join(addressedTo, ",")}`,
    ),
    "|",
  );

const withLoopStatuses = (circleStatuses: Option.Option<StatusSet>): StatusSet => ({
  statuses: Array.appendAll(
    Array.map(DEFAULT_STATUS_SET.statuses, (status): StatusEntry => status),
    Option.match(circleStatuses, {
      onNone: (): ReadonlyArray<StatusEntry> => [],
      onSome: ({ statuses }) => statuses,
    }),
  ),
});

export interface LoadCardContextOptions {
  readonly circle: CircleScope;
  readonly postId: string;
  readonly sources: HashSet.HashSet<MessageSource>;
}

export const loadCardContext = Effect.fn("circleChat.cards.load")(function* ({
  circle,
  postId,
  sources,
}: LoadCardContextOptions) {
  const db = yield* PrismaService;

  const [
    row,
    messageRows,
    latestChange,
    references,
    circleStatuses,
    lastSettledAsk,
    lastStatus,
    externalWaits,
  ] = yield* Effect.all(
    [
      db.conversationCard
        .findFirst({
          where: { id: postId, teamId: circle.teamId, post: { mergedIntoPostId: null } },
          select: CARD_REFRESH_SELECT,
        })
        .pipe(Effect.map(Option.fromNullable)),
      loadCardMessageRows(postId, CARD_MESSAGE_WINDOW),
      db.conversationStatusChange
        .findFirst({
          where: { postId },
          orderBy: { createdAt: "desc" },
          select: { evidenceAt: true },
        })
        .pipe(Effect.map(Option.fromNullable)),
      loadCardReferences([postId]),
      loadStatusSet(circle.teamId),
      loadLastSettledAsk(postId),
      loadLastStatusHeard(postId),
      loadOpenExternalWaits(postId),
    ],
    { concurrency: "unbounded" },
  );

  if (Option.isNone(row)) return Either.left<CardRefreshSkipReason>("missing_card");

  const rows = Array.filter(Array.map(messageRows, toStructuringMessage), ({ message }) =>
    HashSet.has(sources, message.source),
  );
  const messages = Array.map(rows, ({ message }) => message);

  if (!Array.isNonEmptyReadonlyArray(messages)) {
    return Either.left<CardRefreshSkipReason>("no_messages");
  }

  const kept = HashSet.fromIterable(Array.map(messages, ({ id }) => id));
  const keptRows = Array.filter(messageRows, ({ id }) => HashSet.has(kept, id));
  const reactions = Array.flatMap(keptRows, reactionEvidenceOf);
  const asks = derivedAsks(messages);
  const stored = toConversationCard(row.value).card;
  const card = {
    ...withDerivedAsks(stored, asks),
    references: references.get(postId) ?? [],
    lastMessages: Array.takeRight(messages, CARD_LAST_MESSAGES),
  };
  const people = yield* loadPeople({ rows, ids: referencedPeople({ messages, cards: [card] }) });

  const personActed = Array.filter(asks.acted, ({ message }) => isPersonAuthored(message));
  const engagedChanged =
    !row.value.engaged &&
    engagedNow({
      acts: Array.flatMap(personActed, ({ acts }) => acts),
      authorIds: [
        ...Array.filterMap(row.value.members, ({ memberId, messageCount }) =>
          Option.liftPredicate(memberId, () => messageCount > 0),
        ),
        ...Array.filterMap(messages, (message) =>
          Option.liftPredicate(message.authorId, () => isPersonAuthored(message)),
        ),
      ],
      personMessageCount: Math.max(
        Array.reduce(row.value.members, 0, (total, { messageCount }) => total + messageCount),
        Array.filter(messages, isPersonAuthored).length,
      ),
      phases: [row.value.phase],
      setByPerson: row.value.phaseSource === "person",
    });

  return Either.right<CardContext>({
    circle,
    state: stateOf(row.value),
    agreementCleared: Option.map(
      Array.head(row.value.statusChanges),
      ({ createdAt, evidenceAt }): AgreementClear => ({
        atMs: createdAt.getTime(),
        evidenceAtMs: evidenceAt.getTime(),
      }),
    ),
    heardSinceMs: Math.min(
      row.value.phaseChangedAt.getTime(),
      Option.getOrElse(
        Option.map(latestChange, ({ evidenceAt }) => evidenceAt.getTime()),
        () => Number.POSITIVE_INFINITY,
      ),
    ),
    card,
    messages,
    reactions,
    timedReactions: Array.flatMap(keptRows, timedReactionsOf),
    lastSettledAsk,
    lastStatusHeardMs: lastStatus,
    openQuestionsChanged:
      openQuestionsKey(stored.openQuestions) !== openQuestionsKey(asks.openQuestions),
    engagedChanged,
    rows,
    asks,
    people,
    circleStatuses,
    statusSet: withLoopStatuses(circleStatuses),
    events: eventsOf(row.value),
    privacy: Array.some(messages, ({ source }) => source !== "native"),
    externalWaits,
  });
});

export interface LoadCardStateOptions {
  readonly teamId: string;
  readonly postId: string;
}

export const loadCardState = Effect.fn("circleChat.cards.loadState")(function* ({
  teamId,
  postId,
}: LoadCardStateOptions) {
  const db = yield* PrismaService;

  const row = yield* db.conversationCard.findFirst({
    where: { id: postId, teamId, post: { mergedIntoPostId: null } },
    select: CARD_CONTEXT_SELECT,
  });

  return Option.map(Option.fromNullable(row), stateOf);
});
