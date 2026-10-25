import type { Prisma } from "@reintersect/database/generatedClient";
import type { MirroredCard } from "@reintersect/zero/server";
import type { ApplyBase } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option, Schema } from "effect";
import {
  mirroredMessageIds,
  mirroredRowId,
  statusChangeCopyId,
  targetCircleStatusId,
} from "#connect/reintersect/structureIds";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const STATUS_CHANGE_WINDOW = 20;

const OpenQuestionsSchema = Schema.Array(
  Schema.Struct({
    messageId: Schema.String,
    askedBy: Schema.String,
    addressedTo: Schema.Array(Schema.String),
  }),
);

export const SOURCE_CARD_SELECT = {
  id: true,
  teamId: true,
  titleText: true,
  titleSource: true,
  phase: true,
  circleStatusId: true,
  phaseSource: true,
  phaseChangedAt: true,
  whereStands: true,
  lineShown: true,
  waitingWhy: true,
  waitingOnRoom: true,
  agreedStatement: true,
  agreedMessageId: true,
  agreedEvidenceMessageIds: true,
  agreedAt: true,
  agreedProposalScore: true,
  engaged: true,
  openQuestions: true,
  lastMessageAt: true,
  revision: true,
  post: { select: { mergedIntoPostId: true } },
  statusChanges: {
    orderBy: { createdAt: "desc" },
    take: STATUS_CHANGE_WINDOW,
    select: {
      id: true,
      fromPhase: true,
      toPhase: true,
      fromStatusId: true,
      toStatusId: true,
      source: true,
      cause: true,
      why: true,
      whyMessageId: true,
      evidenceMessageIds: true,
      waitingOnRoom: true,
      evidenceAt: true,
      createdAt: true,
    },
  },
} satisfies Prisma.ConversationCardSelect;

export type SourceCard = Prisma.ConversationCardGetPayload<{ select: typeof SOURCE_CARD_SELECT }>;

export const loadSourceCard = Effect.fn("connect.structure.loadSourceCard")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const card = yield* db.conversationCard.findUnique({
    where: { id: postId },
    select: SOURCE_CARD_SELECT,
  });

  return Option.fromNullable(card);
});

const messageIdsOf = (card: SourceCard, openQuestions: typeof OpenQuestionsSchema.Type) => [
  ...Option.toArray(Option.fromNullable(card.agreedMessageId)),
  ...card.agreedEvidenceMessageIds,
  ...Array.map(openQuestions, ({ messageId }) => messageId),
  ...Array.flatMap(card.statusChanges, ({ whyMessageId, evidenceMessageIds }) => [
    ...Option.toArray(Option.fromNullable(whyMessageId)),
    ...evidenceMessageIds,
  ]),
];

export interface MirroredCardOptions {
  readonly base: ApplyBase;
  readonly card: SourceCard;
  readonly targetTeamId: string;
  readonly targetPostId: Option.Option<string>;
}

export const mirroredCard = Effect.fn("connect.structure.mirroredCard")(function* ({
  base,
  card,
  targetTeamId,
  targetPostId,
}: MirroredCardOptions) {
  const db = yield* PrismaService;

  const { sourcePeer, targetPeer } = base;
  const openQuestions = Option.getOrElse(
    Schema.decodeUnknownOption(OpenQuestionsSchema)(card.openQuestions),
    () => [],
  );
  const messages = yield* mirroredMessageIds({
    targetPeerId: targetPeer.id,
    sourceIds: messageIdsOf(card, openQuestions),
  });
  const authors = yield* db.teamMessageBoardPostComment.findMany({
    where: { id: { in: Array.fromIterable(HashMap.values(messages)) }, ...PUBLISHED_COMMENT },
    select: { id: true, authorId: true },
  });
  const statuses = yield* db.circleStatus.findMany({
    where: { teamId: targetTeamId },
    select: { id: true },
  });
  const statusIds = Array.map(statuses, ({ id }) => id);
  const sourceChangeIds = Array.map(card.statusChanges, ({ id }) => id);
  const localChanges = yield* Effect.transposeMapOption(targetPostId, (postId) =>
    db.conversationStatusChange.findMany({
      where: { postId, id: { in: sourceChangeIds } },
      select: { id: true },
    }),
  );
  const localChangeIds = HashSet.fromIterable(
    Array.map(
      Option.getOrElse(localChanges, () => []),
      ({ id }) => id,
    ),
  );
  const mergedInto = yield* Effect.transposeMapOption(
    Option.fromNullable(card.post.mergedIntoPostId),
    (postId) => mirroredRowId({ targetPeerId: targetPeer.id, sourceRow: { postId } }),
  );
  const currentMerge = yield* Effect.transposeMapOption(targetPostId, (postId) =>
    db.teamMessageBoardPost.findUnique({
      where: { id: postId },
      select: { mergedIntoPostId: true },
    }),
  );

  const message = (id: string | null) =>
    Option.flatMap(Option.fromNullable(id), (sourceId) => HashMap.get(messages, sourceId));
  const messageList = (ids: ReadonlyArray<string>) => Array.filterMap(ids, (id) => message(id));
  const authorOf = (id: string) =>
    Option.map(
      Array.findFirst(authors, (row) => row.id === id),
      ({ authorId }) => authorId,
    );
  const status = (id: string | null) =>
    Option.getOrNull(
      Option.filter(
        Option.map(Option.fromNullable(id), (sourceStatusId) =>
          targetCircleStatusId({
            sourceStatusId,
            sourcePeerId: sourcePeer.id,
            targetPeerId: targetPeer.id,
            targetStatusIds: statusIds,
          }),
        ),
        (statusId) => Array.contains(statusIds, statusId),
      ),
    );
  const mergeTarget = Option.match(mergedInto, {
    onNone: () => null,
    onSome: (mapped) =>
      Option.getOrElse(mapped, () =>
        Option.getOrNull(
          Option.flatMap(
            Option.flatMap(currentMerge, Option.fromNullable),
            ({ mergedIntoPostId }) => Option.fromNullable(mergedIntoPostId),
          ),
        ),
      ),
  });

  return {
    titleText: card.titleText,
    titleSource: card.titleSource,
    phase: card.phase,
    circleStatusId: status(card.circleStatusId),
    phaseSource: card.phaseSource,
    phaseChangedAt: card.phaseChangedAt.getTime(),
    whereStands: card.whereStands,
    lineShown: card.lineShown,
    waitingWhy: card.waitingWhy,
    waitingOnRoom: card.waitingOnRoom,
    agreedStatement: card.agreedStatement,
    agreedMessageId: Option.getOrNull(message(card.agreedMessageId)),
    agreedEvidenceMessageIds: messageList(card.agreedEvidenceMessageIds),
    agreedAt: card.agreedAt?.getTime() ?? null,
    agreedProposalScore: card.agreedProposalScore,
    engaged: card.engaged,
    openQuestions: Array.filterMap(openQuestions, (question) =>
      Option.flatMap(message(question.messageId), (messageId) =>
        Option.map(authorOf(messageId), (askedBy) => ({ messageId, askedBy, addressedTo: [] })),
      ),
    ),
    lastMessageAt: card.lastMessageAt.getTime(),
    revision: card.revision,
    mergedIntoPostId: mergeTarget,
    statusChanges: Array.filterMap(Array.reverse(card.statusChanges), (change) =>
      Option.liftPredicate(
        {
          id: statusChangeCopyId(change.id, targetPeer.id),
          fromPhase: change.fromPhase,
          toPhase: change.toPhase,
          fromStatusId: status(change.fromStatusId),
          toStatusId: status(change.toStatusId),
          source: change.source,
          cause: change.cause,
          why: change.why,
          whyMessageId: Option.getOrNull(message(change.whyMessageId)),
          evidenceMessageIds: messageList(change.evidenceMessageIds),
          waitingOnRoom: change.waitingOnRoom,
          evidenceAt: change.evidenceAt.getTime(),
          createdAt: change.createdAt.getTime(),
        },
        () => !HashSet.has(localChangeIds, change.id),
      ),
    ),
  } satisfies MirroredCard;
});
