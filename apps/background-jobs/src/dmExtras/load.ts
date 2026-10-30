import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import type { TimedReaction } from "@reintersect/chat-structuring/status";
import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { PromiseCursor } from "./structure.ts";
import type { DmPair } from "./types.ts";
import { PROMISE_CONTEXT_MAX } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order, pipe, Record } from "effect";
import { VOICE_MEMO_TEXT_SELECT } from "#ai/voiceMemoTexts";
import { contentFacts } from "#circleChat/load/content";
import { userDisplayName } from "#circleChat/load/messages";
import { peopleName } from "#circleChat/load/people";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { DM_STRUCTURE_WINDOW_MESSAGES } from "./constants.ts";

export const DM_MESSAGE_SELECT = {
  id: true,
  content: true,
  createdAt: true,
  editedAt: true,
  fromMemberId: true,
  toMemberId: true,
  replyToMessageId: true,
  reactions: { select: { emoji: true, memberId: true, createdAt: true } },
  voiceMemos: { select: VOICE_MEMO_TEXT_SELECT },
} satisfies Prisma.MemberChatMessageSelect;

export type DmMessageRow = Prisma.MemberChatMessageGetPayload<{ select: typeof DM_MESSAGE_SELECT }>;

export const DM_WINDOW_SELECT = {
  ...DM_MESSAGE_SELECT,
  chatImportDirectMessage: { select: { id: true } },
} satisfies Prisma.MemberChatMessageSelect;

export type DmWindowRow = Prisma.MemberChatMessageGetPayload<{ select: typeof DM_WINDOW_SELECT }>;

export const isImportedRow = ({ chatImportDirectMessage }: DmWindowRow) =>
  chatImportDirectMessage !== null;

export const pairWhere = ({ memberAId, memberBId }: Pick<DmPair, "memberAId" | "memberBId">) =>
  ({
    ...PUBLISHED_DM,
    OR: [
      { fromMemberId: memberAId, toMemberId: memberBId },
      { fromMemberId: memberBId, toMemberId: memberAId },
    ],
  }) satisfies Prisma.MemberChatMessageWhereInput;

const reactionsOf = (row: DmMessageRow) =>
  pipe(
    Array.groupBy(row.reactions, ({ emoji }) => emoji),
    Record.toEntries,
    Array.map(([emoji, reactions]) => ({
      emoji,
      actorIds: Array.dedupe(Array.map(reactions, ({ memberId }) => memberId)),
    })),
  );

export const dmChatMessage = (row: DmMessageRow, pair: DmPair): ChatMessage => {
  const facts = contentFacts(row.content as JSONContent, row.voiceMemos);
  const inPair = (memberId: string) => memberId === pair.memberAId || memberId === pair.memberBId;

  return {
    id: row.id,
    authorId: row.fromMemberId,
    authorKind: "member",
    createdAt: row.createdAt.toISOString(),
    ...Option.match(Option.fromNullable(row.editedAt), {
      onNone: () => ({}),
      onSome: (editedAt) => ({ editedAt: editedAt.toISOString() }),
    }),
    text: facts.text,
    ...Option.match(Option.fromNullable(row.replyToMessageId), {
      onNone: () => ({}),
      onSome: (replyToId) => ({ replyToId }),
    }),
    mentions: Array.filter(facts.mentions, inPair),
    references: facts.references,
    attachments: [],
    reactions: reactionsOf(row),
    source: "native",
  };
};

export const timedReactionsOf = (row: DmMessageRow) =>
  Array.map(
    row.reactions,
    ({ emoji, memberId, createdAt }): TimedReaction => ({
      messageId: row.id,
      emoji,
      actorId: memberId,
      atMs: createdAt.getTime(),
    }),
  );

const chronological = Order.combine(
  Order.mapInput(Order.Date, ({ createdAt }: DmMessageRow) => createdAt),
  Order.mapInput(Order.string, ({ id }: DmMessageRow) => id),
);

const throughWhere = (through: Option.Option<PromiseCursor>) =>
  Option.match(through, {
    onNone: () => ({}),
    onSome: ({ at, id }) => ({
      AND: [{ OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lte: id } }] }],
    }),
  }) satisfies Prisma.MemberChatMessageWhereInput;

export const loadPairWindow = Effect.fn("dmExtras.load.pairWindow")(function* (
  pair: DmPair,
  through: Option.Option<PromiseCursor>,
) {
  const db = yield* PrismaService;

  const rows = yield* db.memberChatMessage.findMany({
    where: { kind: "message", ...pairWhere(pair), ...throughWhere(through) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: DM_STRUCTURE_WINDOW_MESSAGES,
    select: DM_WINDOW_SELECT,
  });

  return Array.sort(rows, chronological);
});

export interface LoadPairHistoryOptions {
  readonly pair: DmPair;
  readonly since: Date;
  readonly through: PromiseCursor;
}

export const loadPairHistory = Effect.fn("dmExtras.load.pairHistory")(function* ({
  pair,
  since,
  through,
}: LoadPairHistoryOptions) {
  const db = yield* PrismaService;

  const where = {
    kind: "message",
    ...pairWhere(pair),
  } satisfies Prisma.MemberChatMessageWhereInput;
  const [earlier, recent] = yield* Effect.all([
    db.memberChatMessage.findMany({
      where: { ...where, createdAt: { lt: since } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PROMISE_CONTEXT_MAX,
      select: DM_WINDOW_SELECT,
    }),
    db.memberChatMessage.findMany({
      where: { ...where, createdAt: { gte: since }, ...throughWhere(Option.some(through)) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: DM_WINDOW_SELECT,
    }),
  ]);

  return { context: Array.sort(earlier, chronological), recent };
});

export interface PairPerson {
  readonly id: string;
  readonly name: string;
  readonly timeZone: string | null;
  readonly userId: string;
}

export const loadPairPeople = Effect.fn("dmExtras.load.pairPeople")(function* (pair: DmPair) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { id: { in: [pair.memberAId, pair.memberBId] } },
    select: {
      id: true,
      userId: true,
      timeZone: true,
      user: { select: { name: true, firstName: true, lastName: true } },
    },
  });

  return Array.filterMap(members, ({ id, userId, timeZone, user }) =>
    Option.map(
      Option.flatMap(userDisplayName(user), peopleName),
      (name): PairPerson => ({ id, name, timeZone, userId }),
    ),
  );
});

export const peopleOf = (persons: ReadonlyArray<PairPerson>): People =>
  Record.fromEntries(Array.map(persons, ({ id, name }) => [id, name] as const));
