import type { JSONContent } from "@tiptap/core";
import type { PromotionAuthorSource } from "#chatImport/authorResolver";
import type { ChatCircleTarget, ChatSliceCursor, ChatSliceRow } from "#chatImport/chat/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { resolvePromotionAuthor } from "#chatImport/authorResolver";
import { reactionNamesOf, reactorIdsOf } from "#chatImport/chat/plan";
import { FILE_SELECT, PERSON_SELECT } from "#chatImport/promotion";

export const CHAT_SLICE_ROWS = 200;

const NewestRows = Schema.Array(
  Schema.Struct({ sourceChannelId: Schema.String, newestAt: Schema.DateFromSelf }),
);

const CHAT_SLICE_SELECT = {
  id: true,
  provider: true,
  kind: true,
  sourceChannelId: true,
  sourceMessageId: true,
  sourceThreadId: true,
  replyToSourceMessageId: true,
  content: true,
  plainText: true,
  reactions: true,
  editedAt: true,
  createdAt: true,
  author: { select: PERSON_SELECT },
} as const;

type ChatSliceRecord = Prisma.ChatArchiveMessageGetPayload<{ select: typeof CHAT_SLICE_SELECT }>;

const sliceRowOf = ({ author, content, ...row }: ChatSliceRecord) =>
  Option.map(
    Option.fromNullable(author),
    (person): ChatSliceRow => ({
      ...row,
      content: content as JSONContent | null,
      author: person,
    }),
  );

interface EligibleChannelsOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly windowStartAt: Date | null;
}

export const loadChatChannels = Effect.fn("chatImport.chat.loadChannels")(function* ({
  importId,
  teamId,
  windowStartAt,
}: EligibleChannelsOptions) {
  const db = yield* PrismaService;

  const channels = yield* db.chatImportChannel.findMany({
    where: { importId, decision: { not: "skip" }, group: { teamId, confirmed: true } },
    select: {
      id: true,
      sourceChannelId: true,
      name: true,
      purpose: true,
      kind: true,
      decision: true,
      isArchived: true,
      newestMessageAt: true,
      foldedPostId: true,
      foldSkipReason: true,
    },
  });
  const open = Array.filter(channels, ({ decision }) => decision !== "fold");
  const folds = Array.filter(
    channels,
    ({ decision, foldSkipReason }) => decision === "fold" && foldSkipReason === null,
  );
  const foldChannelIds = Array.map(folds, ({ sourceChannelId }) => sourceChannelId);
  const newest = yield* db
    .$queryRaw(Prisma.sql`
      SELECT "sourceChannelId" AS "sourceChannelId", max("createdAt") AS "newestAt"
      FROM "ChatArchiveMessage"
      WHERE "importId" = ${importId}
        AND "teamId" = ${teamId}
        AND "sourceChannelId" = ANY(${foldChannelIds}::text[])
      GROUP BY "sourceChannelId"
    `)
    .pipe(Effect.flatMap((rows) => Schema.decodeUnknown(NewestRows)(rows).pipe(Effect.orDie)));
  const newestByChannel = HashMap.fromIterable(
    Array.map(newest, ({ sourceChannelId, newestAt }) => [sourceChannelId, newestAt] as const),
  );
  const insideWindow = (sourceChannelId: string) =>
    Option.match(Option.fromNullable(windowStartAt), {
      onNone: () => true,
      onSome: (start) =>
        Option.exists(HashMap.get(newestByChannel, sourceChannelId), (at) => at >= start),
    });
  const [staleFolds, liveFolds] = Array.partition(folds, ({ sourceChannelId }) =>
    insideWindow(sourceChannelId),
  );

  return { open, liveFolds, staleFolds };
});

interface LoadChatSliceOptions {
  readonly importId: string;
  readonly teamId: string;
  readonly sourceChannelIds: ReadonlyArray<string>;
  readonly after: Option.Option<ChatSliceCursor>;
  readonly where?: Prisma.ChatArchiveMessageWhereInput;
}

export const loadChatSlice = Effect.fn("chatImport.chat.loadSlice")(function* ({
  importId,
  teamId,
  sourceChannelIds,
  after,
  where = {},
}: LoadChatSliceOptions) {
  const db = yield* PrismaService;

  const found = yield* db.chatArchiveMessage.findMany({
    where: {
      AND: [where],
      importId,
      teamId,
      materializedAt: null,
      promotedAt: null,
      author: { isNot: null },
      sourceChannelId: { in: [...sourceChannelIds] },
      ...Option.match(after, {
        onNone: () => ({}),
        onSome: ({ afterCreatedAt, afterId }) => ({
          OR: [
            { createdAt: { gt: new Date(afterCreatedAt) } },
            { createdAt: new Date(afterCreatedAt), id: { gt: afterId } },
          ],
        }),
      }),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: CHAT_SLICE_ROWS,
    select: CHAT_SLICE_SELECT,
  });

  return {
    rows: Array.filterMap(found, sliceRowOf),
    nextCursor: pipe(
      Array.last(found),
      Option.filter(() => found.length === CHAT_SLICE_ROWS),
      Option.map(
        (last): ChatSliceCursor => ({
          afterCreatedAt: last.createdAt.toISOString(),
          afterId: last.id,
        }),
      ),
    ),
  };
});

interface LoadOpenChatRowsOptions {
  readonly importId: string;
  readonly where: Prisma.ChatArchiveMessageWhereInput;
}

export const loadOpenChatRows = Effect.fn("chatImport.chat.loadOpenRows")(function* ({
  importId,
  where,
}: LoadOpenChatRowsOptions) {
  const db = yield* PrismaService;

  const found = yield* db.chatArchiveMessage.findMany({
    where: {
      AND: [where, { importId, materializedAt: null, promotedAt: null, author: { isNot: null } }],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { teamId: true, ...CHAT_SLICE_SELECT },
  });

  return Array.filterMap(found, ({ teamId, ...record }) =>
    Option.map(sliceRowOf(record), (row) => ({ teamId, row })),
  );
});

const resolveActors = (people: ReadonlyArray<PromotionAuthorSource>) =>
  Effect.forEach(
    Array.dedupeWith(people, (left, right) => left.id === right.id),
    (person) =>
      resolvePromotionAuthor(person).pipe(
        Effect.map(({ authorId }) => [person.id, authorId] as const),
      ),
  ).pipe(Effect.map(HashMap.fromIterable));

interface LoadChunkInputsOptions {
  readonly target: ChatCircleTarget;
  readonly organizationId: string;
  readonly rows: ReadonlyArray<ChatSliceRow>;
  readonly commentIds: ReadonlyArray<string>;
}

export const loadChunkInputs = Effect.fn("chatImport.chat.loadChunkInputs")(function* ({
  target,
  organizationId,
  rows,
  commentIds,
}: LoadChunkInputsOptions) {
  const db = yield* PrismaService;

  const reactorSourceIds = reactorIdsOf(rows);
  const emojiNames = reactionNamesOf(rows);
  const [files, existing, reactorPeople, emoji] = yield* Effect.all(
    [
      db.chatArchiveMessageFile.findMany({
        where: { messageId: { in: Array.map(rows, ({ id }) => id) } },
        select: FILE_SELECT,
      }),
      db.teamMessageBoardPostComment.findMany({
        where: { id: { in: [...commentIds] } },
        select: { id: true },
      }),
      Array.isNonEmptyReadonlyArray(reactorSourceIds)
        ? db.chatImportPerson.findMany({
            where: {
              importId: target.importId,
              sourceUserId: { in: [...reactorSourceIds] },
              isBot: false,
            },
            select: { sourceUserId: true, ...PERSON_SELECT },
          })
        : Effect.succeed([]),
      Array.isNonEmptyReadonlyArray(emojiNames)
        ? db.customEmoji.findMany({
            where: { organizationId, activeName: { in: [...emojiNames] }, deletedAt: null },
            select: { id: true, activeName: true },
          })
        : Effect.succeed([]),
    ],
    { concurrency: 4 },
  );
  const authors = yield* resolveActors(Array.map(rows, ({ author }) => author));
  const reactorActors = yield* resolveActors(reactorPeople);

  return {
    files,
    authors,
    existingCommentIds: HashSet.fromIterable(Array.map(existing, ({ id }) => id)),
    reactors: HashMap.fromIterable(
      Array.filterMap(reactorPeople, ({ id, sourceUserId }) =>
        Option.map(HashMap.get(reactorActors, id), (actorId) => [sourceUserId, actorId] as const),
      ),
    ),
    customEmoji: HashMap.fromIterable(
      Array.filterMap(emoji, ({ id, activeName }) =>
        Option.map(Option.fromNullable(activeName), (name) => [name, id] as const),
      ),
    ),
  };
});
