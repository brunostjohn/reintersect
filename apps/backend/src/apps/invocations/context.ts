import type { ActorIdentityRow } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import type { ActionContextMessage, BuildActionContextOptions, NamedMember } from "./types";
import {
  ACTOR_IDENTITY_SELECT,
  type PrismaConnectionError,
  PrismaService,
} from "@reintersect/database";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Match, Option, Order, pipe } from "effect";
import { actionAuthor, memberAuthor, plainMessageText } from "./target";

const CONTEXT_MESSAGE_TEXT_MAX_LENGTH = 2000;
const CONTEXT_TEXT_BUDGET = 32_000;
const THREAD_LIMIT = 40;
const CONVERSATION_LIMIT = 40;
const SURROUNDING_SIDE = 15;
const CHAIN_DEPTH = 20;

interface ContextRow {
  readonly id: string;
  readonly content: JSONContent;
  readonly createdAt: Date;
  readonly author: ActionContextMessage["author"];
}

interface ChainRow extends ContextRow {
  readonly parentId: string | null;
}

interface ChainSource {
  readonly load: (
    id: string,
  ) => Effect.Effect<Option.Option<ChainRow>, PrismaConnectionError, PrismaService>;
  readonly children: (
    ids: ReadonlyArray<string>,
  ) => Effect.Effect<ReadonlyArray<ChainRow>, PrismaConnectionError, PrismaService>;
}

const COMMENT_ROW = {
  id: true,
  content: true,
  createdAt: true,
  repliesToId: true,
  replyToMessageId: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} as const;

const DM_ROW = {
  id: true,
  content: true,
  createdAt: true,
  replyToMessageId: true,
  fromMember: { select: { id: true, user: { select: { name: true } } } },
} as const;

const byCreatedAt = Order.mapInput(
  Order.Date,
  (row: { readonly createdAt: Date }) => row.createdAt,
);

const contextMessages = (rows: ReadonlyArray<ContextRow>) =>
  Effect.forEach(Array.sort(rows, byCreatedAt), (row) =>
    Effect.map(
      plainMessageText({
        title: Option.none(),
        content: row.content,
        maxLength: CONTEXT_MESSAGE_TEXT_MAX_LENGTH,
      }),
      (text): ActionContextMessage => ({
        id: row.id,
        text,
        author: row.author,
        createdAt: row.createdAt,
      }),
    ),
  ).pipe(
    Effect.map((messages) =>
      pipe(
        Array.reverse(messages),
        Array.scan(0, (used, { text }) => used + text.length),
        Array.drop(1),
        Array.zip(Array.reverse(messages)),
        Array.takeWhile(([used]) => used <= CONTEXT_TEXT_BUDGET),
        Array.map(([, message]) => message),
        Array.reverse,
      ),
    ),
  );

const chainRoot = (source: ChainSource, start: ChainRow) =>
  Effect.iterate(
    { row: start, depth: 0, done: false },
    {
      while: ({ done, depth }) => !done && depth < CHAIN_DEPTH,
      body: ({ row, depth }) =>
        Option.match(Option.fromNullable(row.parentId), {
          onNone: () => Effect.succeed({ row, depth, done: true }),
          onSome: (parentId) =>
            Effect.map(
              source.load(parentId),
              Option.match({
                onNone: () => ({ row, depth, done: true }),
                onSome: (parent) => ({ row: parent, depth: depth + 1, done: false }),
              }),
            ),
        }),
    },
  ).pipe(Effect.map(({ row }) => row));

const replyChain = Effect.fn("appInvocations.replyChain")(function* (
  source: ChainSource,
  startId: string,
) {
  const start = yield* source.load(startId);

  if (Option.isNone(start)) return [];

  const root = yield* chainRoot(source, start.value);
  const tree = yield* Effect.iterate(
    { collected: [root], frontier: [root.id], depth: 0 },
    {
      while: ({ collected, frontier, depth }) =>
        Array.isNonEmptyReadonlyArray(frontier) &&
        collected.length < THREAD_LIMIT &&
        depth < CHAIN_DEPTH,
      body: ({ collected, frontier, depth }) =>
        Effect.map(source.children(frontier), (children) => ({
          collected: [...collected, ...children],
          frontier: Array.map(children, ({ id }) => id),
          depth: depth + 1,
        })),
    },
  );

  return Array.take(tree.collected, THREAD_LIMIT);
});

const commentChain = (teamId: string, inline: boolean): ChainSource => ({
  load: (id) =>
    Effect.flatMap(PrismaService, (db) =>
      db.teamMessageBoardPostComment.findFirst({
        where: {
          id,
          internal: false,
          uploadStaged: false,
          OR: [{ teamId }, { post: { teamId } }],
        },
        select: COMMENT_ROW,
      }),
    ).pipe(Effect.map((row) => Option.map(Option.fromNullable(row), commentRow(inline)))),
  children: (ids) =>
    Effect.flatMap(PrismaService, (db) =>
      db.teamMessageBoardPostComment.findMany({
        where: {
          internal: false,
          uploadStaged: false,
          OR: [{ teamId }, { post: { teamId } }],
          ...(inline ? { replyToMessageId: { in: [...ids] } } : { repliesToId: { in: [...ids] } }),
        },
        orderBy: { createdAt: "asc" },
        take: THREAD_LIMIT,
        select: COMMENT_ROW,
      }),
    ).pipe(Effect.map(Array.map(commentRow(inline)))),
});

interface StoredRow {
  readonly id: string;
  readonly content: JSONContent;
  readonly createdAt: Date;
  readonly replyToMessageId: string | null;
}

interface CommentContextRow extends StoredRow {
  readonly repliesToId: string | null;
  readonly author: ActorIdentityRow;
}

interface DmContextRow extends StoredRow {
  readonly fromMember: NamedMember;
}

const commentRow =
  (inline: boolean) =>
  (row: CommentContextRow): ChainRow => ({
    id: row.id,
    content: row.content,
    createdAt: row.createdAt,
    author: actionAuthor(row.author),
    parentId: inline ? row.replyToMessageId : row.repliesToId,
  });

const dmRow = (row: DmContextRow): ChainRow => ({
  id: row.id,
  content: row.content,
  createdAt: row.createdAt,
  author: memberAuthor(row.fromMember),
  parentId: row.replyToMessageId,
});

const dmPair = (memberId: string, partnerId: string) => ({
  OR: [
    { fromMemberId: memberId, toMemberId: partnerId },
    { fromMemberId: partnerId, toMemberId: memberId },
  ],
});

const dmChain = (memberId: string, partnerId: string): ChainSource => ({
  load: (id) =>
    Effect.flatMap(PrismaService, (db) =>
      db.memberChatMessage.findFirst({
        where: { id, uploadStaged: false, ...dmPair(memberId, partnerId) },
        select: DM_ROW,
      }),
    ).pipe(Effect.map((row) => Option.map(Option.fromNullable(row), dmRow))),
  children: (ids) =>
    Effect.flatMap(PrismaService, (db) =>
      db.memberChatMessage.findMany({
        where: {
          replyToMessageId: { in: [...ids] },
          uploadStaged: false,
          ...dmPair(memberId, partnerId),
        },
        orderBy: { createdAt: "asc" },
        take: THREAD_LIMIT,
        select: DM_ROW,
      }),
    ).pipe(Effect.map(Array.map(dmRow))),
});

const conversationContext = Effect.fn("appInvocations.conversationContext")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
    where: { id: postId },
    select: {
      id: true,
      title: true,
      card: {
        select: {
          titleText: true,
          agreedStatement: true,
          phase: true,
          circleStatus: { select: { label: true } },
          members: {
            where: { participant: true },
            select: { member: { select: { id: true, user: { select: { name: true } } } } },
          },
        },
      },
    },
  });
  const latest = yield* db.teamMessageBoardPostComment.findMany({
    where: { postId, internal: false, uploadStaged: false },
    orderBy: { createdAt: "desc" },
    take: CONVERSATION_LIMIT,
    select: COMMENT_ROW,
  });
  const title = yield* Option.match(Option.fromNullable(post.card?.titleText), {
    onNone: () => convertToPlainText("title", post.title),
    onSome: Effect.succeed,
  });

  return {
    id: post.id,
    title,
    status: post.card?.circleStatus?.label ?? post.card?.phase ?? null,
    agreed: post.card?.agreedStatement ?? null,
    participants: Array.map(post.card?.members ?? [], ({ member }) => memberAuthor(member)),
    messages: yield* contextMessages(Array.map(latest, commentRow(true))),
  };
});

const surroundingChat = Effect.fn("appInvocations.surroundingChat")(function* (
  teamId: string,
  messageId: string,
) {
  const db = yield* PrismaService;

  const entry = yield* db.circleStreamEntry.findUnique({
    where: { messageId },
    select: { id: true },
  });

  if (entry === null) return [];

  const around = (direction: "before" | "after") =>
    db.circleStreamEntry.findMany({
      where: {
        teamId,
        kind: "message",
        id: direction === "before" ? { lt: entry.id } : { gt: entry.id },
        message: { internal: false },
      },
      orderBy: { id: direction === "before" ? "desc" : "asc" },
      take: SURROUNDING_SIDE,
      select: { message: { select: COMMENT_ROW } },
    });
  const before = yield* around("before");
  const after = yield* around("after");

  return yield* contextMessages(
    Array.filterMap([...before, ...after], ({ message }) =>
      Option.map(Option.fromNullable(message), commentRow(true)),
    ),
  );
});

interface SurroundingDmOptions {
  readonly memberId: string;
  readonly partnerId: string;
  readonly createdAt: Date;
}

const surroundingDm = Effect.fn("appInvocations.surroundingDm")(function* ({
  memberId,
  partnerId,
  createdAt,
}: SurroundingDmOptions) {
  const db = yield* PrismaService;

  const around = (direction: "before" | "after") =>
    db.memberChatMessage.findMany({
      where: {
        ...dmPair(memberId, partnerId),
        uploadStaged: false,
        createdAt: direction === "before" ? { lt: createdAt } : { gt: createdAt },
      },
      orderBy: { createdAt: direction === "before" ? "desc" : "asc" },
      take: SURROUNDING_SIDE,
      select: DM_ROW,
    });
  const before = yield* around("before");
  const after = yield* around("after");

  return yield* contextMessages(Array.map([...before, ...after], dmRow));
});

const threadContext = Effect.fn("appInvocations.threadContext")(function* ({
  target,
  invokerMemberId,
}: BuildActionContextOptions) {
  const rows = yield* Match.value(target).pipe(
    Match.when({ host: "chat_message" }, ({ teamId, message }) =>
      replyChain(commentChain(teamId ?? "", true), message.id),
    ),
    Match.when({ host: "reply" }, ({ teamId, message }) =>
      replyChain(commentChain(teamId ?? "", false), message.id),
    ),
    Match.when({ host: "dm_message" }, ({ partnerMemberId, message }) =>
      replyChain(dmChain(invokerMemberId, partnerMemberId ?? ""), message.id),
    ),
    Match.orElse(() => Effect.succeed(Array.empty<ChainRow>())),
  );

  return yield* contextMessages(rows);
});

const wideContext = Effect.fn("appInvocations.wideContext")(function* ({
  target,
  invokerMemberId,
}: BuildActionContextOptions) {
  if (target.conversationId !== null) {
    return { conversation: yield* conversationContext(target.conversationId) };
  }
  if (target.partnerMemberId !== null) {
    return {
      surrounding: yield* surroundingDm({
        memberId: invokerMemberId,
        partnerId: target.partnerMemberId,
        createdAt: target.message.createdAt,
      }),
    };
  }

  return { surrounding: yield* surroundingChat(target.teamId ?? "", target.message.id) };
});

export const buildActionContext = Effect.fn("appInvocations.buildContext")(function* (
  options: BuildActionContextOptions,
) {
  const { level, target } = options;
  const extra = yield* Match.value(level).pipe(
    Match.when("message", () => Effect.succeed({})),
    Match.when("thread", () => Effect.map(threadContext(options), (thread) => ({ thread }))),
    Match.when("conversation", () => wideContext(options)),
    Match.exhaustive,
  );

  return { level, message: target.message, ...extra };
});
