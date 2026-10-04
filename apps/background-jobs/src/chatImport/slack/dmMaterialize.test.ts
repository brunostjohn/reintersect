import { afterEach, describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Ref } from "effect";
import { vi } from "vitest";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { materializeDirectMessages, materializeDmPair } from "#chatImport/slack/dmMaterialize";
import { DM_MATERIALIZE_CHUNK } from "#chatImport/slack/dmPair";

const IMPORT_ID = "chat-import-dms";

const SEEDED_PAIR_MESSAGES = 3;

const LARGE_PAIR_MESSAGES = 5000;

const ADA_GRACE = { importId: IMPORT_ID, fromSourceUserId: "U1", toSourceUserId: "U2" };

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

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
  readonly sourceDmId: string;
  readonly from: string;
  readonly to: string;
  readonly minute: number;
  readonly text: string;
  readonly withContent?: boolean;
  readonly reactions?: PrismaJson.ChatArchiveReactions;
}

const staged = ({
  id,
  sourceDmId,
  from,
  to,
  minute,
  text,
  withContent,
  reactions,
}: StagedOptions) => ({
  id,
  importId: IMPORT_ID,
  sourceDmId,
  fromSourceUserId: from,
  toSourceUserId: to,
  sourceMessageId: `${1_757_462_400 + minute * 60}.000100`,
  ...(withContent === false ? {} : { content: textDocument(text) }),
  plainText: text,
  reactions: reactions ?? [],
  createdAt: new Date(Date.UTC(2026, 8, 10, 9, minute)),
});

const bulkRows = (count: number) =>
  Array.makeBy(count, (index) =>
    staged({
      id: `sdm_bulk_${String(index).padStart(5, "0")}`,
      sourceDmId: "D9",
      from: index % 2 === 0 ? "U1" : "U2",
      to: index % 2 === 0 ? "U2" : "U1",
      minute: 10 + index,
      text: `Message ${index}`,
    }),
  );

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  const ada = yield* createMember("ada");
  const grace = yield* createMember("grace");
  const linus = yield* createMember("linus");

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      status: "completed",
    },
  });
  yield* db.chatImportPerson.createMany({
    data: [
      { importId: IMPORT_ID, sourceUserId: "U1", displayName: "Ada", matchedMemberId: ada.id },
      { importId: IMPORT_ID, sourceUserId: "U2", displayName: "Grace", matchedMemberId: grace.id },
      { importId: IMPORT_ID, sourceUserId: "U3", displayName: "Linus" },
    ],
  });
  yield* db.chatImportDirectMessage.createMany({
    data: [
      staged({ id: "sdm_1", sourceDmId: "D1", from: "U1", to: "U2", minute: 0, text: "Hi Grace" }),
      staged({
        id: "sdm_2",
        sourceDmId: "D1",
        from: "U2",
        to: "U1",
        minute: 1,
        text: "Hi Ada",
        withContent: false,
        reactions: [
          { name: "+1", unicode: "👍", count: 2, sourceUserIds: ["U1", "U3"] },
          { name: "partyparrot", unicode: null, count: 1, sourceUserIds: ["U1"] },
        ],
      }),
      staged({ id: "sdm_3", sourceDmId: "D1", from: "U1", to: "U2", minute: 2, text: "Lunch?" }),
      staged({ id: "sdm_4", sourceDmId: "D2", from: "U3", to: "U1", minute: 3, text: "Hey Ada" }),
    ],
  });

  return { ada, grace, linus };
});

const matchLinus = Effect.fn("test.matchLinus")(function* (linusId: string) {
  const db = yield* PrismaService;

  yield* db.chatImportPerson.update({
    where: { importId_sourceUserId: { importId: IMPORT_ID, sourceUserId: "U3" } },
    data: { matchedMemberId: linusId },
  });
});

const conversationOf = (fromMemberId: string, toMemberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatConversation.findUnique({
      where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
      select: { messageCount: true, eventCount: true, unreadCount: true, lastReadMessageId: true },
    }),
  );

const importCounters = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({
    where: { id: IMPORT_ID },
    select: { dmMessagesImported: true, dmConversationsImported: true },
  }),
);

const messagesWith = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatMessage.count({
      where: { OR: [{ fromMemberId: memberId }, { toMemberId: memberId }] },
    }),
  );

const newestMessageId = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatMessage.findFirstOrThrow({
      where: { OR: [{ fromMemberId: memberId }, { toMemberId: memberId }] },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    }),
  ).pipe(Effect.map(({ id }) => id));

const importedEvents = Effect.flatMap(PosthogTest, (posthog) =>
  Effect.map(posthog.getCapturedEvents, (events) =>
    Array.filter(events, ({ event }) => event === "import_dms_imported"),
  ),
);

const scheduledPairs = Effect.flatMap(ChatImportSchedulingRecorder, Ref.get);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("materializeDirectMessages", () => {
  it.effect("schedules one pair job per matched pair and writes no messages itself", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* materializeDirectMessages({ importId: IMPORT_ID });

      expect(yield* scheduledPairs).toEqual([{ job: "materializeDmPair", ...ADA_GRACE }]);
      expect(yield* db.memberChatMessage.count({ where: { fromMemberId: "ada-member" } })).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules every matched pair once in a stable order", () =>
    Effect.gen(function* () {
      const { linus } = yield* seed;

      yield* matchLinus(linus.id);
      yield* materializeDirectMessages({ importId: IMPORT_ID });

      expect(yield* scheduledPairs).toEqual([
        { job: "materializeDmPair", ...ADA_GRACE },
        {
          job: "materializeDmPair",
          importId: IMPORT_ID,
          fromSourceUserId: "U1",
          toSourceUserId: "U3",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules only the claimed person's pairs", () =>
    Effect.gen(function* () {
      const { linus } = yield* seed;

      yield* matchLinus(linus.id);
      yield* materializeDirectMessages({ importId: IMPORT_ID, sourceUserId: "U3" });

      expect(yield* scheduledPairs).toEqual([
        {
          job: "materializeDmPair",
          importId: IMPORT_ID,
          fromSourceUserId: "U1",
          toSourceUserId: "U3",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips pairs with nothing left to materialize", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* materializeDmPair(ADA_GRACE);
      yield* materializeDirectMessages({ importId: IMPORT_ID });

      expect(yield* scheduledPairs).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});

describe("materializeDmPair", () => {
  it.effect("imports a matched pair as read history once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada, grace } = yield* seed;

      yield* materializeDmPair({
        importId: IMPORT_ID,
        fromSourceUserId: "U2",
        toSourceUserId: "U1",
      });

      const messages = yield* db.memberChatMessage.findMany({
        where: { OR: [{ fromMemberId: ada.id }, { toMemberId: ada.id }] },
        orderBy: { createdAt: "asc" },
        include: { reactions: { select: { emoji: true, memberId: true } } },
      });
      const newest = messages[messages.length - 1]?.id;
      const rows = yield* db.chatImportDirectMessage.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { id: "asc" },
      });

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
        Array.map(rows, ({ materializedMessageId, materializedAt }) => [
          materializedMessageId !== null,
          materializedAt !== null,
        ]),
      ).toEqual([
        [true, true],
        [true, true],
        [true, true],
        [false, false],
      ]);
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
      expect(yield* importCounters).toEqual({ dmMessagesImported: 3, dmConversationsImported: 1 });
      expect(Array.map(yield* importedEvents, ({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, provider: "slack", conversations: 1, messages: 3 },
      ]);

      yield* materializeDmPair(ADA_GRACE);

      expect(yield* db.memberChatMessage.count({ where: { fromMemberId: ada.id } })).toBe(2);
      expect(yield* importCounters).toEqual({ dmMessagesImported: 3, dmConversationsImported: 1 });
      expect(yield* importedEvents).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reports the import's direct messages once, after its last matched pair", () =>
    Effect.gen(function* () {
      const { linus } = yield* seed;

      yield* matchLinus(linus.id);
      yield* materializeDmPair(ADA_GRACE);

      expect(yield* importedEvents).toEqual([]);

      yield* materializeDmPair({
        importId: IMPORT_ID,
        fromSourceUserId: "U1",
        toSourceUserId: "U3",
      });
      yield* materializeDmPair(ADA_GRACE);

      expect(Array.map(yield* importedEvents, ({ properties }) => properties)).toMatchObject([
        {
          import_id: IMPORT_ID,
          conversations: 2,
          messages: SEEDED_PAIR_MESSAGES + 1,
          $insert_id: `chat-import-dms-imported-${IMPORT_ID}`,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a pair alone until both people are matched", () =>
    Effect.gen(function* () {
      const { ada } = yield* seed;

      yield* materializeDmPair({
        importId: IMPORT_ID,
        fromSourceUserId: "U1",
        toSourceUserId: "U3",
      });

      expect(yield* messagesWith(ada.id)).toBe(0);
      expect(yield* importCounters).toEqual({ dmMessagesImported: 0, dmConversationsImported: 0 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("imports a claimed person's pair into their existing conversations", () =>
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
      yield* matchLinus(linus.id);
      yield* materializeDmPair({
        importId: IMPORT_ID,
        fromSourceUserId: "U1",
        toSourceUserId: "U3",
      });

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
      expect(yield* importCounters).toEqual({ dmMessagesImported: 1, dmConversationsImported: 1 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "materializes a 5,000 message pair in chunks of constant statements",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { ada, grace } = yield* seed;

        yield* db.chatImportDirectMessage.createMany({
          data: bulkRows(LARGE_PAIR_MESSAGES - SEEDED_PAIR_MESSAGES),
        });

        const transactions = vi.spyOn(db, "$transaction");
        const messageBatches = vi.spyOn(db.memberChatMessage, "createMany");
        const singleMessages = vi.spyOn(db.memberChatMessage, "create");
        const statements = [
          vi.spyOn(db, "$queryRaw"),
          vi.spyOn(db, "$executeRaw"),
          vi.spyOn(db.chatImportDirectMessage, "findMany"),
          vi.spyOn(db.chatImportDirectMessage, "findFirst"),
          messageBatches,
          vi.spyOn(db.memberChatMessageReaction, "createMany"),
          vi.spyOn(db.memberChatConversation, "updateMany"),
          vi.spyOn(db.memberChatConversation, "upsert"),
          vi.spyOn(db.chatImport, "update"),
        ];

        yield* materializeDmPair(ADA_GRACE);

        const chunks = LARGE_PAIR_MESSAGES / DM_MATERIALIZE_CHUNK;
        const statementCount = Array.reduce(
          statements,
          0,
          (sum, spy) => sum + spy.mock.calls.length,
        );

        expect(messageBatches).toHaveBeenCalledTimes(chunks);
        expect(singleMessages).not.toHaveBeenCalled();
        expect(transactions).toHaveBeenCalledTimes(chunks + 1);
        expect(statementCount).toBeLessThanOrEqual(transactions.mock.calls.length * 10);
        expect(
          yield* db.chatImportDirectMessage.count({
            where: { importId: IMPORT_ID, sourceDmId: { in: ["D1", "D9"] }, materializedAt: null },
          }),
        ).toBe(0);
        expect(yield* db.memberChatMessage.count({ where: { fromMemberId: ada.id } })).toBe(2501);
        expect(yield* db.memberChatMessage.count({ where: { fromMemberId: grace.id } })).toBe(2499);
        expect(yield* conversationOf(ada.id, grace.id)).toEqual({
          messageCount: LARGE_PAIR_MESSAGES,
          eventCount: LARGE_PAIR_MESSAGES,
          unreadCount: 0,
          lastReadMessageId: yield* newestMessageId(ada.id),
        });
        expect(yield* importCounters).toEqual({
          dmMessagesImported: LARGE_PAIR_MESSAGES,
          dmConversationsImported: 1,
        });
        expect(Array.map(yield* importedEvents, ({ properties }) => properties)).toMatchObject([
          { import_id: IMPORT_ID, conversations: 1, messages: LARGE_PAIR_MESSAGES },
        ]);
      }).pipe(Effect.provide(testLayer)),
    120_000,
  );

  it.effect("resumes a partially materialized pair without duplicating messages", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada, grace } = yield* seed;

      yield* db.chatImportDirectMessage.createMany({
        data: bulkRows(450 - SEEDED_PAIR_MESSAGES),
      });

      const { createMany } = db.memberChatMessage;
      const interrupted = vi
        .spyOn(db.memberChatMessage, "createMany")
        .mockImplementationOnce(createMany)
        .mockImplementationOnce(() => Effect.die(new Error("worker lost")));

      expect(Exit.isFailure(yield* Effect.exit(materializeDmPair(ADA_GRACE)))).toBe(true);
      expect(yield* messagesWith(ada.id)).toBe(DM_MATERIALIZE_CHUNK);
      expect(yield* importCounters).toEqual({
        dmMessagesImported: DM_MATERIALIZE_CHUNK,
        dmConversationsImported: 1,
      });
      expect(yield* importedEvents).toHaveLength(0);

      interrupted.mockRestore();
      yield* materializeDmPair(ADA_GRACE);

      const newest = yield* newestMessageId(ada.id);

      expect(yield* messagesWith(ada.id)).toBe(450);
      expect(
        yield* db.chatImportDirectMessage.count({
          where: { importId: IMPORT_ID, materializedMessageId: { not: null } },
        }),
      ).toBe(450);
      expect(yield* conversationOf(ada.id, grace.id)).toMatchObject({
        messageCount: 450,
        lastReadMessageId: newest,
      });
      expect(yield* conversationOf(grace.id, ada.id)).toMatchObject({
        messageCount: 450,
        lastReadMessageId: newest,
      });
      expect(yield* importCounters).toEqual({
        dmMessagesImported: 450,
        dmConversationsImported: 1,
      });
      expect(Array.map(yield* importedEvents, ({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, conversations: 1, messages: 450 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks a row without a renderable document as materialized without a message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatImportDirectMessage.create({
        data: staged({
          id: "sdm_empty",
          sourceDmId: "D1",
          from: "U1",
          to: "U2",
          minute: 5,
          text: "",
          withContent: false,
        }),
      });
      yield* materializeDmPair(ADA_GRACE);

      expect(
        yield* db.chatImportDirectMessage.findUniqueOrThrow({
          where: { id: "sdm_empty" },
          select: { materializedMessageId: true, materializedAt: true },
        }),
      ).toEqual({ materializedMessageId: null, materializedAt: expect.any(Date) });
      expect(yield* importCounters).toEqual({ dmMessagesImported: 3, dmConversationsImported: 1 });
    }).pipe(Effect.provide(testLayer)),
  );
});
