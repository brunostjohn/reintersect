import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Redacted, Ref } from "effect";
import { vi } from "vitest";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { attachDirectMessageFile } from "#chatImport/slack/dmFiles";
import { materializeDirectMessages, materializeDmPair } from "#chatImport/slack/dmMaterialize";
import { DM_MATERIALIZE_CHUNK } from "#chatImport/slack/dmPair";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const importHistory = vi.hoisted(() => ({
  holdDmHistoryCursor: vi.fn(),
  runImportedDmHistory: vi.fn(),
}));

vi.mock("#dmExtras/importHistory", () => importHistory);

const IMPORT_ID = "chat-import-dms";

const SEEDED_PAIR_MESSAGES = 3;

const LARGE_PAIR_MESSAGES = 5000;

const CHUNKED_PAIR_MESSAGES = 450;

const ADA_GRACE = { importId: IMPORT_ID, fromSourceUserId: "U1", toSourceUserId: "U2" };

const ADA_GRACE_PAIR = {
  organizationId: REINTERSECT_ORG_ID,
  memberAId: "ada-member",
  memberBId: "grace-member",
};

const ROADMAP_PERMALINK = "https://acme.slack.com/files/U2/F1/roadmap.pdf";

const NOTES_PERMALINK = "https://acme.slack.com/files/U1/F2/notes.txt";

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  BackgroundJobsTestLayer,
  RedisTestLayer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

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
  readonly editedAt?: Date;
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
  editedAt,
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
  editedAt: editedAt ?? null,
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

const scheduledCalls = Effect.flatMap(ChatImportSchedulingRecorder, Ref.get);

const scheduledPairs = Effect.map(
  scheduledCalls,
  Array.filter(({ job }) => job === "materializeDmPair"),
);

const scheduledBindings = Effect.map(
  scheduledCalls,
  Array.filter(({ job }) => job === "bindReferences"),
);

const searchSyncPayloads = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map((jobs) =>
    Array.map(
      Array.filter(jobs, ({ jobId }) => jobId === "sync-direct-message-to-meilisearch"),
      ({ payload }) => payload,
    ),
  ),
);

const pairMessages = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberChatMessage.findMany({
      where: { OR: [{ fromMemberId: memberId }, { toMemberId: memberId }] },
      orderBy: { createdAt: "asc" },
      select: { id: true, content: true, createdAt: true, fromMemberId: true },
    }),
  );

interface SeedFileOptions {
  readonly sourceFileId: string;
  readonly firstMessageId: string;
  readonly name: string;
  readonly mimetype: string;
  readonly permalink: string | null;
  readonly fileUploadId?: string;
}

const seedFile = Effect.fn("test.seedDmFile")(function* ({
  sourceFileId,
  firstMessageId,
  name,
  mimetype,
  permalink,
  fileUploadId,
}: SeedFileOptions) {
  const db = yield* PrismaService;

  yield* Effect.transposeMapOption(Option.fromNullable(fileUploadId), (id) =>
    db.fileUpload.create({
      data: {
        id,
        fileName: name,
        mimeType: mimetype,
        fileSize: 2048,
        memberId: BRUNO_MEMBER_ID,
        uploadLocation: "ChatArchive",
        locationId: firstMessageId,
        bucket: "test-bucket",
        objectUrl: `${REINTERSECT_ORG_ID}/files/${id}`,
        status: "Uploaded",
      },
    }),
  );
  yield* db.chatImportFile.create({
    data: {
      importId: IMPORT_ID,
      sourceFileId,
      name,
      mimetype,
      sizeBytes: 2048,
      downloadUrl: `https://files.slack.test/${sourceFileId}`,
      permalink,
      firstMessageId,
      messageAt: new Date(Date.UTC(2026, 8, 10, 9, 1)),
      status: fileUploadId === undefined ? "pending" : "uploaded",
      fileUploadId: fileUploadId ?? null,
    },
  });
});

const uploadPlacement = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.fileUpload.findUniqueOrThrow({
      where: { id },
      select: {
        uploadLocation: true,
        locationId: true,
        memberChatMessageId: true,
        memberId: true,
      },
    }),
  );

beforeEach(() => {
  importHistory.holdDmHistoryCursor.mockReset().mockReturnValue(Effect.void);
  importHistory.runImportedDmHistory.mockReset().mockReturnValue(Effect.void);
});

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
          vi.spyOn(db.chatImportFile, "updateMany"),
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
        expect(statementCount).toBeLessThanOrEqual(transactions.mock.calls.length * 11);
        expect(importHistory.holdDmHistoryCursor).toHaveBeenCalledTimes(chunks);
        expect(yield* searchSyncPayloads).toHaveLength(LARGE_PAIR_MESSAGES);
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

  it.effect("dates imported reactions at their message's time, not the import's", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { grace } = yield* seed;

      yield* materializeDmPair(ADA_GRACE);

      const sentAt = new Date(Date.UTC(2026, 8, 10, 9, 1));

      expect(
        yield* db.memberChatMessageReaction.findMany({
          where: { message: { fromMemberId: grace.id } },
          select: { emoji: true, createdAt: true, message: { select: { createdAt: true } } },
        }),
      ).toEqual([{ emoji: "👍", createdAt: sentAt, message: { createdAt: sentAt } }]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps an edited message's edited time", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada } = yield* seed;
      const editedAt = new Date(Date.UTC(2026, 8, 10, 9, 8));

      yield* db.chatImportDirectMessage.create({
        data: staged({
          id: "sdm_edited",
          sourceDmId: "D1",
          from: "U1",
          to: "U2",
          minute: 6,
          text: "Lunch at noon?",
          editedAt,
        }),
      });
      yield* materializeDmPair(ADA_GRACE);

      expect(
        yield* db.memberChatMessage.findMany({
          where: { fromMemberId: ada.id },
          orderBy: { createdAt: "asc" },
          select: { createdAt: true, editedAt: true },
        }),
      ).toEqual([
        { createdAt: new Date(Date.UTC(2026, 8, 10, 9, 0)), editedAt: null },
        { createdAt: new Date(Date.UTC(2026, 8, 10, 9, 2)), editedAt: null },
        { createdAt: new Date(Date.UTC(2026, 8, 10, 9, 6)), editedAt },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("attaches downloaded files and links the ones still on their way", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada, grace } = yield* seed;

      yield* seedFile({
        sourceFileId: "F1",
        firstMessageId: "sdm_2",
        name: "roadmap.pdf",
        mimetype: "application/pdf",
        permalink: ROADMAP_PERMALINK,
        fileUploadId: "upload-roadmap",
      });
      yield* seedFile({
        sourceFileId: "F2",
        firstMessageId: "sdm_3",
        name: "notes.txt",
        mimetype: "text/plain",
        permalink: NOTES_PERMALINK,
      });
      yield* materializeDmPair(ADA_GRACE);

      const messages = yield* pairMessages(ada.id);
      const roadmapMessageId = messages[1]?.id;

      expect(Array.map(messages, ({ content }) => content)).toMatchObject([
        textDocument("Hi Grace"),
        {
          type: "doc",
          content: [
            ...(textDocument("Hi Ada").content ?? []),
            { type: "file", attrs: { id: "upload-roadmap", title: "roadmap.pdf" } },
          ],
        },
        {
          type: "doc",
          content: [
            ...(textDocument("Lunch?").content ?? []),
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "notes.txt",
                  marks: [{ type: "link", attrs: { href: NOTES_PERMALINK } }],
                },
              ],
            },
          ],
        },
      ]);
      expect(yield* uploadPlacement("upload-roadmap")).toEqual({
        uploadLocation: "Message",
        locationId: roadmapMessageId,
        memberChatMessageId: roadmapMessageId,
        memberId: grace.id,
      });
      expect(
        yield* db.chatImportFile.findUniqueOrThrow({
          where: { importId_sourceFileId: { importId: IMPORT_ID, sourceFileId: "F2" } },
          select: { priority: true },
        }),
      ).toEqual({ priority: 0 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("swaps a file's link for the file once it downloads after its message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada } = yield* seed;

      yield* seedFile({
        sourceFileId: "F2",
        firstMessageId: "sdm_3",
        name: "notes.txt",
        mimetype: "text/plain",
        permalink: NOTES_PERMALINK,
      });
      yield* materializeDmPair(ADA_GRACE);
      yield* db.fileUpload.create({
        data: {
          id: "upload-notes",
          fileName: "notes.txt",
          mimeType: "text/plain",
          fileSize: 10,
          memberId: BRUNO_MEMBER_ID,
          uploadLocation: "ChatArchive",
          locationId: "sdm_3",
          bucket: "test-bucket",
          objectUrl: `${REINTERSECT_ORG_ID}/files/upload-notes`,
          status: "Uploaded",
        },
      });

      const lunchId = (yield* pairMessages(ada.id))[2]?.id ?? "";

      yield* attachDirectMessageFile({
        file: {
          firstMessageId: "sdm_3",
          name: "notes.txt",
          mimetype: "text/plain",
          permalink: NOTES_PERMALINK,
        },
        fileUploadId: "upload-notes",
        sizeBytes: 10,
      });

      expect(
        yield* db.memberChatMessage.findUniqueOrThrow({
          where: { id: lunchId },
          select: { content: true },
        }),
      ).toMatchObject({
        content: {
          type: "doc",
          content: [
            ...(textDocument("Lunch?").content ?? []),
            { type: "file", attrs: { id: "upload-notes", title: "notes.txt", size: 10 } },
          ],
        },
      });
      expect(yield* uploadPlacement("upload-notes")).toEqual({
        uploadLocation: "Message",
        locationId: lunchId,
        memberChatMessageId: lunchId,
        memberId: ada.id,
      });
      expect(yield* searchSyncPayloads).toEqual([
        ...Array.map(yield* pairMessages(ada.id), ({ id }) => ({ messageId: id })),
        { messageId: lunchId },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("imports direct messages that only share a file", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada } = yield* seed;

      yield* db.chatImportDirectMessage.createMany({
        data: [
          staged({
            id: "sdm_photo",
            sourceDmId: "D1",
            from: "U1",
            to: "U2",
            minute: 5,
            text: "",
            withContent: false,
          }),
          staged({
            id: "sdm_notes",
            sourceDmId: "D1",
            from: "U1",
            to: "U2",
            minute: 6,
            text: "",
            withContent: false,
          }),
        ],
      });
      yield* seedFile({
        sourceFileId: "F3",
        firstMessageId: "sdm_photo",
        name: "whiteboard.png",
        mimetype: "image/png",
        permalink: null,
        fileUploadId: "upload-photo",
      });
      yield* seedFile({
        sourceFileId: "F2",
        firstMessageId: "sdm_notes",
        name: "notes.txt",
        mimetype: "text/plain",
        permalink: NOTES_PERMALINK,
      });
      yield* materializeDmPair(ADA_GRACE);

      const fileOnly = yield* db.chatImportDirectMessage.findMany({
        where: { id: { in: ["sdm_photo", "sdm_notes"] } },
        orderBy: { createdAt: "asc" },
        select: { materializedMessage: { select: { fromMemberId: true, content: true } } },
      });

      expect(fileOnly).toMatchObject([
        {
          materializedMessage: {
            fromMemberId: ada.id,
            content: {
              type: "doc",
              content: [{ type: "image", attrs: { id: "upload-photo", src: "upload-photo" } }],
            },
          },
        },
        {
          materializedMessage: {
            fromMemberId: ada.id,
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "notes.txt" }],
                },
              ],
            },
          },
        },
      ]);
      expect(yield* importCounters).toEqual({ dmMessagesImported: 5, dmConversationsImported: 1 });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("holds the pair's history cursor through each chunk's newest message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada } = yield* seed;

      yield* db.chatImportDirectMessage.createMany({
        data: bulkRows(CHUNKED_PAIR_MESSAGES - SEEDED_PAIR_MESSAGES),
      });
      yield* materializeDmPair(ADA_GRACE);

      const messages = yield* pairMessages(ada.id);
      const newestOfChunk = (chunk: number) =>
        messages[Math.min((chunk + 1) * DM_MATERIALIZE_CHUNK, messages.length) - 1];

      expect(messages).toHaveLength(CHUNKED_PAIR_MESSAGES);
      expect(importHistory.holdDmHistoryCursor.mock.calls).toEqual(
        Array.map([0, 1, 2], (chunk) => [
          {
            ...ADA_GRACE_PAIR,
            throughAt: newestOfChunk(chunk)?.createdAt,
            throughId: newestOfChunk(chunk)?.id,
          },
        ]),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("structures each pair's imported history once, after its last chunk", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { linus } = yield* seed;

      yield* db.chatImportDirectMessage.createMany({
        data: bulkRows(CHUNKED_PAIR_MESSAGES - SEEDED_PAIR_MESSAGES),
      });
      yield* materializeDmPair(ADA_GRACE);

      expect(importHistory.runImportedDmHistory.mock.calls).toEqual([[ADA_GRACE_PAIR]]);

      yield* materializeDmPair({
        importId: IMPORT_ID,
        fromSourceUserId: "U1",
        toSourceUserId: "U3",
      });

      expect(importHistory.runImportedDmHistory).toHaveBeenCalledTimes(1);

      yield* matchLinus(linus.id);
      yield* materializeDmPair({
        importId: IMPORT_ID,
        fromSourceUserId: "U1",
        toSourceUserId: "U3",
      });

      expect(importHistory.runImportedDmHistory.mock.calls).toEqual([
        [ADA_GRACE_PAIR],
        [
          {
            organizationId: REINTERSECT_ORG_ID,
            memberAId: "ada-member",
            memberBId: "linus-member",
          },
        ],
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("structures the pair's history again when a retry finds it already imported", () =>
    Effect.gen(function* () {
      const { ada } = yield* seed;

      importHistory.runImportedDmHistory.mockReturnValueOnce(
        Effect.die(new Error("model unavailable")),
      );

      expect(Exit.isFailure(yield* Effect.exit(materializeDmPair(ADA_GRACE)))).toBe(true);

      yield* materializeDmPair(ADA_GRACE);

      expect(yield* messagesWith(ada.id)).toBe(SEEDED_PAIR_MESSAGES);
      expect(importHistory.runImportedDmHistory.mock.calls).toEqual([
        [ADA_GRACE_PAIR],
        [ADA_GRACE_PAIR],
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules the import's DM reference binding once its last pair is in", () =>
    Effect.gen(function* () {
      const { linus } = yield* seed;

      yield* matchLinus(linus.id);
      yield* materializeDmPair(ADA_GRACE);

      expect(yield* scheduledBindings).toEqual([]);

      yield* materializeDmPair({
        importId: IMPORT_ID,
        fromSourceUserId: "U1",
        toSourceUserId: "U3",
      });

      expect(yield* scheduledBindings).toEqual([
        { job: "bindReferences", importId: IMPORT_ID, source: "dm" },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("queues a search sync for every imported message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada } = yield* seed;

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

      expect(yield* searchSyncPayloads).toEqual(
        Array.map(yield* pairMessages(ada.id), ({ id }) => ({ messageId: id })),
      );
      expect(yield* searchSyncPayloads).toHaveLength(SEEDED_PAIR_MESSAGES);
    }).pipe(Effect.provide(testLayer)),
  );
});
