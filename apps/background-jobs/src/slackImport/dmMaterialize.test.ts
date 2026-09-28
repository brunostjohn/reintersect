import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { materializeDirectMessages } from "#slackImport/dmMaterialize";

const IMPORT_ID = "slack-import-dms";

const testLayer = createAllDbsLayer({ seed: true });

const createMember = Effect.fn("test.createDmMember")(function* (name: string) {
  const db = yield* PrismaService;

  yield* db.user.create({
    data: { id: `${name}-user`, email: `${name}@dm.test`, emailVerified: true, name },
  });

  return yield* db.member.create({
    data: {
      id: `${name}-member`,
      organizationId: REINTERSECT_ORG_ID,
      userId: `${name}-user`,
      role: "member",
    },
  });
});

interface StagedOptions {
  readonly id: string;
  readonly slackDmId: string;
  readonly from: string;
  readonly to: string;
  readonly minute: number;
  readonly text: string;
  readonly withContent?: boolean;
  readonly reactions?: PrismaJson.SlackArchiveReactions;
}

const staged = ({
  id,
  slackDmId,
  from,
  to,
  minute,
  text,
  withContent,
  reactions,
}: StagedOptions) => ({
  id,
  importId: IMPORT_ID,
  slackDmId,
  fromSlackUserId: from,
  toSlackUserId: to,
  ts: `${1_757_462_400 + minute * 60}.000100`,
  ...(withContent === false ? {} : { content: textDocument(text) }),
  plainText: text,
  reactions: reactions ?? [],
  createdAt: new Date(Date.UTC(2026, 8, 10, 9, minute)),
});

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  const ada = yield* createMember("ada");
  const grace = yield* createMember("grace");
  const linus = yield* createMember("linus");

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source: "export",
      status: "completed",
    },
  });
  yield* db.slackImportPerson.createMany({
    data: [
      { importId: IMPORT_ID, slackUserId: "U1", displayName: "Ada", matchedMemberId: ada.id },
      { importId: IMPORT_ID, slackUserId: "U2", displayName: "Grace", matchedMemberId: grace.id },
      { importId: IMPORT_ID, slackUserId: "U3", displayName: "Linus" },
    ],
  });
  yield* db.slackImportDirectMessage.createMany({
    data: [
      staged({ id: "sdm_1", slackDmId: "D1", from: "U1", to: "U2", minute: 0, text: "Hi Grace" }),
      staged({
        id: "sdm_2",
        slackDmId: "D1",
        from: "U2",
        to: "U1",
        minute: 1,
        text: "Hi Ada",
        withContent: false,
        reactions: [
          { name: "+1", unicode: "👍", count: 2, slackUserIds: ["U1", "U3"] },
          { name: "partyparrot", unicode: null, count: 1, slackUserIds: ["U1"] },
        ],
      }),
      staged({ id: "sdm_3", slackDmId: "D1", from: "U1", to: "U2", minute: 2, text: "Lunch?" }),
      staged({ id: "sdm_4", slackDmId: "D2", from: "U3", to: "U1", minute: 3, text: "Hey Ada" }),
    ],
  });

  return { ada, grace, linus };
});

const conversationOf = (fromMemberId: string, toMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatConversation.findUnique({
      where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
      select: { messageCount: true, eventCount: true, unreadCount: true, lastReadMessageId: true },
    }),
  );

const importedEvents = Effect.flatMap(PosthogTest, (posthog) =>
  Effect.map(posthog.getCapturedEvents, (events) =>
    Array.filter(events, ({ event }) => event === "slack_import_dms_imported"),
  ),
);

describe("materializeDirectMessages", () => {
  it.effect("imports matched pairs as read history and skips unmatched people", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada, grace } = yield* seed;

      yield* materializeDirectMessages({ importId: IMPORT_ID });

      const messages = yield* db.memberChatMessage.findMany({
        where: { OR: [{ fromMemberId: ada.id }, { toMemberId: ada.id }] },
        orderBy: { createdAt: "asc" },
        include: { reactions: { select: { emoji: true, memberId: true } } },
      });
      const newest = messages[messages.length - 1]?.id;
      const rows = yield* db.slackImportDirectMessage.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { id: "asc" },
      });
      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(
        Array.map(messages, ({ fromMemberId, toMemberId, content, reactions }) => ({
          fromMemberId,
          toMemberId,
          content,
          reactions,
        })),
      ).toEqual([
        {
          fromMemberId: ada.id,
          toMemberId: grace.id,
          content: textDocument("Hi Grace"),
          reactions: [],
        },
        {
          fromMemberId: grace.id,
          toMemberId: ada.id,
          content: textDocument("Hi Ada"),
          reactions: [{ emoji: "👍", memberId: ada.id }],
        },
        {
          fromMemberId: ada.id,
          toMemberId: grace.id,
          content: textDocument("Lunch?"),
          reactions: [],
        },
      ]);
      expect(
        Array.map(rows, ({ materializedMessageId }) => materializedMessageId !== null),
      ).toEqual([true, true, true, false]);
      expect(yield* conversationOf(ada.id, grace.id)).toEqual({
        messageCount: 3,
        eventCount: 3,
        unreadCount: 0,
        lastReadMessageId: newest,
      });
      expect(yield* conversationOf(grace.id, ada.id)).toEqual({
        messageCount: 3,
        eventCount: 3,
        unreadCount: 0,
        lastReadMessageId: newest,
      });
      expect(imported).toMatchObject({ dmMessagesImported: 3, dmConversationsImported: 1 });
      expect(Array.map(yield* importedEvents, ({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, conversations: 1, messages: 3 },
      ]);

      yield* materializeDirectMessages({ importId: IMPORT_ID });

      expect(yield* db.memberChatMessage.count({ where: { fromMemberId: ada.id } })).toBe(2);
      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } })).toMatchObject({
        dmMessagesImported: 3,
        dmConversationsImported: 1,
      });
      expect(yield* importedEvents).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("imports a claimed person's pairs into their existing conversations", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada, linus } = yield* seed;

      yield* db.memberChatConversation.create({
        data: {
          fromMemberId: linus.id,
          toMemberId: ada.id,
          messageCount: 5,
          eventCount: 6,
          unreadCount: 2,
        },
      });
      yield* db.slackImportPerson.update({
        where: { importId_slackUserId: { importId: IMPORT_ID, slackUserId: "U3" } },
        data: { matchedMemberId: linus.id },
      });
      yield* materializeDirectMessages({ importId: IMPORT_ID, slackUserId: "U3" });

      const message = yield* db.memberChatMessage.findFirstOrThrow({
        where: { fromMemberId: linus.id },
      });

      expect(message.toMemberId).toBe(ada.id);
      expect(yield* db.memberChatMessage.count({ where: { fromMemberId: ada.id } })).toBe(0);
      expect(yield* conversationOf(linus.id, ada.id)).toEqual({
        messageCount: 6,
        eventCount: 7,
        unreadCount: 2,
        lastReadMessageId: null,
      });
      expect(yield* conversationOf(ada.id, linus.id)).toEqual({
        messageCount: 1,
        eventCount: 1,
        unreadCount: 0,
        lastReadMessageId: message.id,
      });
      expect(yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } })).toMatchObject({
        dmMessagesImported: 1,
        dmConversationsImported: 1,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
