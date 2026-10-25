import type { JSONContent } from "@tiptap/core";
import { ConversationCardSchema } from "@reintersect/chat-structuring/contract";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { ConversationPhaseSchema } from "@reintersect/effect/schema/circleChat";
import { Array, Effect, HashMap, Option, pipe, Schema, String } from "effect";
import { MESSAGE_LINK_SELECT, messageExcerpt, messageUrl } from "#ai/tools/conversationReplies";
import { formatActorName, formatDisplayName } from "#ai/tools/lib";
import { documentVoiceMemoTexts } from "#ai/voiceMemoTexts";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const OPEN_QUESTIONS_SHOWN = 10;

export const CARD_SUMMARY_SELECT = {
  titleText: true,
  phase: true,
  phaseChangedAt: true,
  whereStands: true,
  waitingWhy: true,
  agreedStatement: true,
  agreedAt: true,
  openQuestions: true,
  lastMessageAt: true,
  circleStatus: { select: { label: true } },
  members: {
    where: { OR: [{ participant: true }, { waitingOn: true }] },
    orderBy: [{ waitingOn: "desc" }, { messageCount: "desc" }, { memberId: "asc" }],
    select: {
      memberId: true,
      participant: true,
      waitingOn: true,
      member: { select: { user: { select: { firstName: true, lastName: true, name: true } } } },
    },
  },
} satisfies Prisma.ConversationCardSelect;

export const CARD_DETAIL_SELECT = {
  ...CARD_SUMMARY_SELECT,
  agreedMessage: { select: MESSAGE_LINK_SELECT },
} satisfies Prisma.ConversationCardSelect;

export type CardSummaryRow = Prisma.ConversationCardGetPayload<{
  select: typeof CARD_SUMMARY_SELECT;
}>;

export type CardDetailRow = Prisma.ConversationCardGetPayload<{
  select: typeof CARD_DETAIL_SELECT;
}>;

type CardMemberRow = CardSummaryRow["members"][number];

const QUESTION_SELECT = {
  ...MESSAGE_LINK_SELECT,
  content: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type QuestionRow = Prisma.TeamMessageBoardPostCommentGetPayload<{
  select: typeof QUESTION_SELECT;
}>;

const Person = Schema.Struct({
  memberId: Schema.String,
  name: Schema.NullOr(Schema.String),
});

export const CompactCard = Schema.Struct({
  phase: ConversationPhaseSchema,
  status: Schema.String.annotations({
    description: "The circle's own label for the status, or the phase when it has none.",
  }),
  whereStands: Schema.NullOr(Schema.String),
  waitingOn: Schema.Array(Schema.String).annotations({
    description: "Names of the people the conversation is waiting on.",
  }),
  waitingWhy: Schema.NullOr(Schema.String),
  agreedStatement: Schema.NullOr(Schema.String),
  openQuestionCount: Schema.Number,
});

export const CardDetail = Schema.Struct({
  phase: ConversationPhaseSchema,
  status: Schema.String,
  phaseChangedAt: Schema.Date,
  whereStands: Schema.NullOr(Schema.String),
  waitingOn: Schema.Array(Person),
  waitingWhy: Schema.NullOr(Schema.String),
  agreed: Schema.NullOr(
    Schema.Struct({
      statement: Schema.String,
      agreedAt: Schema.NullOr(Schema.Date),
      messageId: Schema.NullOr(Schema.String),
      url: Schema.NullOr(Schema.String),
    }),
  ),
  openQuestions: Schema.Array(
    Schema.Struct({
      messageId: Schema.String,
      askedBy: Schema.NullOr(Schema.String),
      addressedTo: Schema.Array(Schema.String),
      excerpt: Schema.String,
      url: Schema.String,
    }),
  ),
  members: Schema.Array(Person).annotations({ description: "The people taking part." }),
  lastMessageAt: Schema.Date,
});

export const cardTitle = (card: Pick<CardSummaryRow, "titleText">) =>
  Option.liftPredicate(String.trim(card.titleText), String.isNonEmpty);

export const cardOpenQuestions = (card: Pick<CardSummaryRow, "openQuestions">) =>
  Option.getOrElse(
    Schema.decodeUnknownOption(ConversationCardSchema.fields.openQuestions)(card.openQuestions),
    () => [],
  );

const person = (member: CardMemberRow) => ({
  memberId: member.memberId,
  name: formatDisplayName(member.member.user),
});

const waitingOn = (card: CardSummaryRow) =>
  Array.map(
    Array.filter(card.members, ({ waitingOn: waiting }) => waiting),
    person,
  );

const statusLabel = (card: CardSummaryRow) => card.circleStatus?.label ?? card.phase;

export const compactCard = (card: CardSummaryRow) => ({
  phase: card.phase,
  status: statusLabel(card),
  whereStands: card.whereStands,
  waitingOn: Array.filterMap(waitingOn(card), ({ name }) => Option.fromNullable(name)),
  waitingWhy: card.waitingWhy,
  agreedStatement: card.agreedStatement,
  openQuestionCount: cardOpenQuestions(card).length,
});

export interface CardDetailOptions {
  readonly card: CardDetailRow;
  readonly organizationId: string;
  readonly postId: string;
  readonly replyScope: Prisma.TeamMessageBoardPostCommentWhereInput;
  readonly teamSlug: string;
}

export const cardDetail = Effect.fn("ai.ReadConversation.cardDetail")(function* ({
  card,
  organizationId,
  postId,
  replyScope,
  teamSlug,
}: CardDetailOptions) {
  const db = yield* PrismaService;

  const asks = Array.take(cardOpenQuestions(card), OPEN_QUESTIONS_SHOWN);
  const rows = yield* Effect.if(Array.isNonEmptyReadonlyArray(asks), {
    onTrue: () =>
      db.teamMessageBoardPostComment.findMany({
        where: {
          ...PUBLISHED_COMMENT,
          id: { in: Array.map(asks, ({ messageId }) => messageId) },
          postId,
          ...replyScope,
        },
        select: QUESTION_SELECT,
      }),
    onFalse: () => Effect.succeed(Array.empty<QuestionRow>()),
  });
  const voiceMemos = yield* documentVoiceMemoTexts({
    organizationId,
    documents: Array.map(rows, ({ content }) => content as JSONContent),
  });
  const names = HashMap.fromIterable(
    Array.map(card.members, (member) => [member.memberId, person(member).name] as const),
  );
  const nameOf = (memberId: string) =>
    Option.flatMap(HashMap.get(names, memberId), Option.fromNullable);
  const openQuestions = yield* Effect.forEach(
    Array.filterMap(asks, (ask) =>
      Option.map(
        Array.findFirst(rows, ({ id }) => id === ask.messageId),
        (row) => ({ ask, row }),
      ),
    ),
    ({ ask, row }) =>
      Effect.map(messageExcerpt(row.content, voiceMemos), (excerpt) => ({
        messageId: row.id,
        askedBy: Option.getOrElse(nameOf(ask.askedBy), () => formatActorName(row.author)),
        addressedTo: Array.filterMap(ask.addressedTo, nameOf),
        excerpt,
        url: messageUrl({ message: row, postId, teamSlug }),
      })),
  );

  return {
    phase: card.phase,
    status: statusLabel(card),
    phaseChangedAt: card.phaseChangedAt,
    whereStands: card.whereStands,
    waitingOn: waitingOn(card),
    waitingWhy: card.waitingWhy,
    agreed: pipe(
      Option.fromNullable(card.agreedStatement),
      Option.map((statement) => ({
        statement,
        agreedAt: card.agreedAt,
        messageId: card.agreedMessage?.id ?? null,
        url: pipe(
          Option.fromNullable(card.agreedMessage),
          Option.map((message) => messageUrl({ message, postId, teamSlug })),
          Option.getOrNull,
        ),
      })),
      Option.getOrNull,
    ),
    openQuestions,
    members: Array.map(
      Array.filter(card.members, ({ participant }) => participant),
      person,
    ),
    lastMessageAt: card.lastMessageAt,
  };
});
