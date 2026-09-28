import type { JSONContent } from "@tiptap/core";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { documentNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Clock, Effect, HashMap, Option, Order, pipe, String } from "effect";
import { importAnalyticsSession } from "#slackImport/runState";

const MATERIALIZABLE_STATUSES = ["active", "completed"] as const;

interface MemberPair {
  readonly slackUserIds: readonly [string, string];
  readonly memberIds: readonly [string, string];
}

interface MessageDocumentSource {
  readonly content: JSONContent | null;
  readonly plainText: string;
}

const plainParagraphs = (plainText: string) =>
  pipe(plainText.split(/\n+/), Array.map(String.trim), Array.filter(String.isNonEmpty));

const messageDocument = ({ content, plainText }: MessageDocumentSource) =>
  validateTiptapDocument({ type: "messages", document: documentNode(content?.content ?? []) }).pipe(
    Effect.orElse(() =>
      validateTiptapDocument({
        type: "messages",
        document: textDocument(plainParagraphs(plainText)),
      }),
    ),
    Effect.option,
  );

const pairKey = (left: string, right: string) => Array.sort([left, right], Order.string).join("/");

const pairWhere = ([left, right]: readonly [string, string]) => ({
  OR: [
    { fromSlackUserId: left, toSlackUserId: right },
    { fromSlackUserId: right, toSlackUserId: left },
  ],
});

interface LoadMemberPairsOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly slackUserId: Option.Option<string>;
}

const loadMemberPairs = Effect.fn("slackImport.loadDmMemberPairs")(function* ({
  importId,
  organizationId,
  slackUserId,
}: LoadMemberPairsOptions) {
  const db = yield* PrismaService;

  const people = yield* db.slackImportPerson.findMany({
    where: {
      importId,
      matchedMember: { organizationId, deactivated: false },
    },
    select: { slackUserId: true, matchedMemberId: true },
  });
  const members = HashMap.fromIterable(
    Array.filterMap(people, ({ slackUserId: id, matchedMemberId }) =>
      Option.map(Option.fromNullable(matchedMemberId), (memberId) => [id, memberId] as const),
    ),
  );
  const directions = yield* db.slackImportDirectMessage.findMany({
    where: {
      importId,
      materializedMessageId: null,
      ...Option.match(slackUserId, {
        onNone: () => ({}),
        onSome: (id) => ({ OR: [{ fromSlackUserId: id }, { toSlackUserId: id }] }),
      }),
    },
    distinct: ["fromSlackUserId", "toSlackUserId"],
    select: { fromSlackUserId: true, toSlackUserId: true },
  });

  return pipe(
    directions,
    Array.dedupeWith(
      (left, right) =>
        pairKey(left.fromSlackUserId, left.toSlackUserId) ===
        pairKey(right.fromSlackUserId, right.toSlackUserId),
    ),
    Array.filterMap(({ fromSlackUserId, toSlackUserId }) =>
      Option.map(
        Option.all([HashMap.get(members, fromSlackUserId), HashMap.get(members, toSlackUserId)]),
        ([fromMemberId, toMemberId]): MemberPair => ({
          slackUserIds: [fromSlackUserId, toSlackUserId],
          memberIds: [fromMemberId, toMemberId],
        }),
      ),
    ),
    Array.filter(({ memberIds: [left, right] }) => left !== right),
    (pairs) => ({ pairs, members }),
  );
});

interface StagedReaction {
  readonly unicode: string | null;
  readonly slackUserIds: ReadonlyArray<string>;
}

interface StagedRow extends MessageDocumentSource {
  readonly id: string;
  readonly fromSlackUserId: string;
  readonly reactions: ReadonlyArray<StagedReaction>;
  readonly createdAt: Date;
}

interface MaterializeRowOptions {
  readonly row: StagedRow;
  readonly pair: MemberPair;
  readonly members: HashMap.HashMap<string, string>;
  readonly now: Date;
}

const materializeRow = Effect.fn("slackImport.materializeDmRow")(function* ({
  row,
  pair,
  members,
  now,
}: MaterializeRowOptions) {
  const db = yield* PrismaService;

  const document = yield* messageDocument(row);

  if (Option.isNone(document)) return Option.none();

  const [leftSlackId] = pair.slackUserIds;
  const [leftMemberId, rightMemberId] = pair.memberIds;
  const [fromMemberId, toMemberId] =
    row.fromSlackUserId === leftSlackId
      ? [leftMemberId, rightMemberId]
      : [rightMemberId, leftMemberId];
  const messageId = createId();

  yield* db.memberChatMessage.create({
    data: {
      id: messageId,
      content: document.value,
      createdAt: row.createdAt,
      updatedAt: row.createdAt,
      fromMemberId,
      toMemberId,
    },
  });

  const claimed = yield* db.slackImportDirectMessage.updateMany({
    where: { id: row.id, materializedMessageId: null },
    data: { materializedMessageId: messageId, materializedAt: now },
  });

  if (claimed.count === 0) {
    yield* db.memberChatMessage.delete({ where: { id: messageId } });

    return Option.none();
  }

  yield* db.memberChatMessageReaction.createMany({
    data: Array.flatMap(row.reactions, ({ unicode, slackUserIds }) =>
      Array.filterMap(slackUserIds, (slackUserId) =>
        Option.all({
          emoji: Option.fromNullable(unicode),
          memberId: HashMap.get(members, slackUserId),
        }).pipe(Option.map((reaction) => ({ ...reaction, messageId, createdAt: now }))),
      ),
    ),
  });

  return Option.some(messageId);
});

interface MaterializePairOptions {
  readonly importId: string;
  readonly pair: MemberPair;
  readonly members: HashMap.HashMap<string, string>;
}

const materializePair = Effect.fn("slackImport.materializeDmPair")(function* ({
  importId,
  pair,
  members,
}: MaterializePairOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const [leftMemberId, rightMemberId] = pair.memberIds;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const where = { importId, ...pairWhere(pair.slackUserIds) };
      const earlier = yield* db.slackImportDirectMessage.count({
        where: { ...where, materializedMessageId: { not: null } },
      });
      const staged = yield* db.slackImportDirectMessage.findMany({
        where: { ...where, materializedMessageId: null },
        orderBy: [{ createdAt: "asc" }, { ts: "asc" }],
        select: {
          id: true,
          fromSlackUserId: true,
          content: true,
          plainText: true,
          reactions: true,
          createdAt: true,
        },
      });

      const created = yield* Effect.forEach(staged, (row) =>
        materializeRow({ row, pair, members, now }),
      ).pipe(Effect.map(Array.getSomes));
      const newest = Array.last(created);

      if (Option.isNone(newest)) return { conversations: 0, messages: 0 };

      const count = created.length;

      yield* Effect.forEach(
        [
          [leftMemberId, rightMemberId],
          [rightMemberId, leftMemberId],
        ] as const,
        ([fromMemberId, toMemberId]) =>
          db.memberChatConversation.upsert({
            where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
            create: {
              fromMemberId,
              toMemberId,
              lastReadMessageId: newest.value,
              unreadCount: 0,
              messageCount: count,
              eventCount: count,
            },
            update: {
              messageCount: { increment: count },
              eventCount: { increment: count },
            },
          }),
        { discard: true },
      );

      const conversations = earlier === 0 ? 1 : 0;

      yield* db.slackImport.update({
        where: { id: importId },
        data: {
          dmMessagesImported: { increment: count },
          dmConversationsImported: { increment: conversations },
        },
      });

      return { conversations, messages: count };
    }),
  );
});

export interface MaterializeDirectMessagesOptions {
  readonly importId: string;
  readonly slackUserId?: string;
}

export const materializeDirectMessages = Effect.fn("slackImport.materializeDirectMessages")(
  function* ({ importId, slackUserId }: MaterializeDirectMessagesOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan({ "slack_import.id": importId });
    const imported = yield* db.slackImport.findFirst({
      where: { id: importId, status: { in: [...MATERIALIZABLE_STATUSES] } },
    });

    if (imported === null) return;

    const { pairs, members } = yield* loadMemberPairs({
      importId,
      organizationId: imported.organizationId,
      slackUserId: Option.fromNullable(slackUserId),
    });
    const results = yield* Effect.forEach(pairs, (pair) =>
      materializePair({ importId, pair, members }),
    );
    const conversations = Array.reduce(results, 0, (sum, result) => sum + result.conversations);
    const messages = Array.reduce(results, 0, (sum, result) => sum + result.messages);

    yield* Effect.annotateCurrentSpan({
      "slack_import.dm.pairs": pairs.length,
      "slack_import.dm.conversations": conversations,
      "slack_import.dm.messages": messages,
    });

    if (messages === 0) return;

    const session = yield* importAnalyticsSession(imported);

    yield* Option.match(session, {
      onNone: () => Effect.void,
      onSome: (analytics) =>
        analytics.capture("slack_import_dms_imported", {
          import_id: importId,
          conversations,
          messages,
          $insert_id: `slack-import-dms-imported-${importId}-${slackUserId ?? "all"}`,
        }),
    });
  },
);
