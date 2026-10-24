import type { ActorIdentityRow } from "@reintersect/database";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewAuthor, ConnectViewDecision } from "@reintersect/effect/schema";
import type { PublicChatCard } from "@reintersect/effect/types";
import type { FrozenDecision } from "./chatFreeze";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { Array, DateTime, Effect, Option, pipe, Schema, String } from "effect";
import { viewTitle } from "#connect/viewSummary";
import { DbError } from "#errors/index";
import { VISIBLE_MESSAGE_WHERE } from "./chatRows";

const OpenQuestionsSchema = Schema.Array(
  Schema.Struct({ messageId: Schema.String, askedBy: Schema.String }),
);

const MEMBER_ACTOR_SELECT = {
  actor: { select: ACTOR_IDENTITY_SELECT },
} satisfies Prisma.MemberSelect;

const PUBLIC_CARD_SELECT = {
  id: true,
  teamId: true,
  titleText: true,
  phase: true,
  engaged: true,
  whereStands: true,
  lineShown: true,
  agreedStatement: true,
  agreedAt: true,
  agreedMessageId: true,
  agreedEvidenceMessageIds: true,
  openQuestions: true,
  lastMessageAt: true,
  circleStatus: { select: { label: true, icon: true, state: true } },
  members: {
    where: { OR: [{ participant: true }, { waitingOn: true }] },
    orderBy: [{ messageCount: "desc" }, { id: "asc" }],
    select: { participant: true, waitingOn: true, member: { select: MEMBER_ACTOR_SELECT } },
  },
  post: {
    select: {
      id: true,
      title: true,
      aiGeneratedTitle: true,
      content: true,
      createdAt: true,
      fromChat: true,
      mergedIntoPostId: true,
      author: { select: ACTOR_IDENTITY_SELECT },
      currentDecision: {
        select: {
          id: true,
          titleText: true,
          summaryText: true,
          document: true,
          createdAt: true,
          participants: {
            where: { role: "action_owner" },
            orderBy: { rank: "asc" },
            select: { member: { select: MEMBER_ACTOR_SELECT } },
          },
        },
      },
    },
  },
} satisfies Prisma.ConversationCardSelect;

export type PublicCardRow = Prisma.ConversationCardGetPayload<{
  select: typeof PUBLIC_CARD_SELECT;
}>;

const cardFailure = () => new DbError({ message: "Failed to load the shared conversation" });

export interface LoadPublicCardOptions {
  readonly postId: string;
  readonly organizationId: string;
}

export const loadPublicCard = Effect.fn("publicLinks.snapshot.card")(function* ({
  postId,
  organizationId,
}: LoadPublicCardOptions) {
  const db = yield* PrismaService;

  return yield* db.conversationCard
    .findFirst({
      where: { id: postId, team: { orgId: organizationId } },
      select: PUBLIC_CARD_SELECT,
    })
    .pipe(
      Effect.mapError(cardFailure),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
    );
});

export const openQuestionIds = (card: Pick<PublicCardRow, "openQuestions">) =>
  pipe(
    Schema.decodeUnknownOption(OpenQuestionsSchema)(card.openQuestions),
    Option.match({
      onNone: () => [],
      onSome: (questions) => Array.map(questions, ({ messageId }) => messageId),
    }),
  );

export const cardDecision = ({ post }: PublicCardRow) =>
  Option.map(
    Option.fromNullable(post.currentDecision),
    (decision): FrozenDecision => ({
      id: decision.id,
      postId: post.id,
      title: decision.titleText,
      document: decision.document,
      decidedAt: decision.createdAt,
      owners: Array.filterMap(decision.participants, ({ member }) =>
        Option.fromNullable(member.actor),
      ),
    }),
  );

export const loadAgreedBy = Effect.fn("publicLinks.snapshot.agreedBy")(function* (
  card: PublicCardRow,
) {
  const db = yield* PrismaService;

  const messageIds = Array.dedupe([
    ...Option.toArray(Option.fromNullable(card.agreedMessageId)),
    ...card.agreedEvidenceMessageIds,
  ]);

  if (!Array.isNonEmptyReadonlyArray(messageIds)) return [];

  const messages = yield* db.teamMessageBoardPostComment
    .findMany({
      where: { id: { in: messageIds }, postId: card.id, ...VISIBLE_MESSAGE_WHERE },
      select: { id: true, author: { select: ACTOR_IDENTITY_SELECT } },
    })
    .pipe(Effect.mapError(cardFailure));

  return Array.dedupeWith(
    Array.filterMap(messageIds, (id) =>
      Option.map(
        Array.findFirst(messages, (message) => message.id === id),
        ({ author }) => author,
      ),
    ),
    (left: ActorIdentityRow, right: ActorIdentityRow) => left.id === right.id,
  );
});

export interface PublicCardQuestion {
  readonly messageId: string;
  readonly author: ActorIdentityRow;
  readonly text: string;
}

export interface ToPublicCardOptions {
  readonly card: PublicCardRow;
  readonly agreedBy: ReadonlyArray<ActorIdentityRow>;
  readonly questions: ReadonlyArray<PublicCardQuestion>;
  readonly messageCount: number;
  readonly pageUrl: string;
  readonly authorOf: (author: ActorIdentityRow) => ConnectViewAuthor;
}

export const toPublicCard = Effect.fn("publicLinks.snapshot.publicCard")(function* ({
  card,
  agreedBy,
  questions,
  messageCount,
  pageUrl,
  authorOf,
}: ToPublicCardOptions) {
  const postTitle = yield* viewTitle(card.post);

  const status = Option.filter(
    Option.fromNullable(card.circleStatus),
    ({ state }) => state === "active",
  );
  const membersWhere = (keep: (member: PublicCardRow["members"][number]) => boolean) =>
    Array.filterMap(Array.filter(card.members, keep), ({ member }) =>
      Option.map(Option.fromNullable(member.actor), authorOf),
    );

  return {
    id: card.id,
    title: Option.getOrElse(
      Option.liftPredicate(card.titleText.trim(), String.isNonEmpty),
      () => postTitle,
    ),
    whereStands: pipe(
      Option.fromNullable(card.whereStands),
      Option.map(String.trim),
      Option.filter(String.isNonEmpty),
      Option.getOrNull,
    ),
    lineShown: card.lineShown,
    status: {
      phase: card.phase,
      engaged: card.engaged,
      label: Option.getOrNull(Option.map(status, ({ label }) => label)),
      icon: Option.getOrNull(Option.flatMapNullable(status, ({ icon }) => icon)),
      waitingOn: card.phase === "waiting" ? membersWhere(({ waitingOn }) => waitingOn) : [],
    },
    agreed: pipe(
      Option.all({
        statement: Option.filter(
          Option.map(Option.fromNullable(card.agreedStatement), String.trim),
          String.isNonEmpty,
        ),
        at: Option.fromNullable(card.agreedAt),
      }),
      Option.map(({ statement, at }) => ({
        statement,
        at: DateTime.unsafeMake(at),
        by: Array.map(agreedBy, authorOf),
      })),
      Option.getOrNull,
    ),
    decision: pipe(
      Option.fromNullable(card.post.currentDecision),
      Option.map(
        (decision): ConnectViewDecision => ({
          id: decision.id,
          title: decision.titleText,
          summary: decision.summaryText,
          resolvedAt: DateTime.unsafeMake(decision.createdAt),
          url: `${pageUrl}#decision`,
        }),
      ),
      Option.getOrNull,
    ),
    openQuestions: Array.map(questions, ({ messageId, author, text }) => ({
      messageId,
      askedBy: authorOf(author),
      text,
    })),
    people: membersWhere(({ participant }) => participant),
    startedBy: authorOf(card.post.author),
    startedAt: DateTime.unsafeMake(card.post.createdAt),
    lastMessageAt: DateTime.unsafeMake(card.lastMessageAt),
    messageCount,
  } satisfies PublicChatCard;
});
