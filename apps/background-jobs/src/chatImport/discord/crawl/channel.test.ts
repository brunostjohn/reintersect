import type { DiscordStubHandler, DiscordStubReply } from "#chatImport/discord/crawl/testDiscord";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Order, Ref } from "effect";
import { runDiscordCrawlChannel } from "#chatImport/discord/crawl/channel";
import {
  discordStubLayer,
  ok,
  snowflakeAt,
  TEST_GUILD_ID,
  wireMessage,
  wireThread,
} from "#chatImport/discord/crawl/testDiscord";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { MemorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "discord-crawl";
const TEXT = "1200000000000000001";
const FORUM = "1200000000000000002";
const FOLD = "1200000000000000003";
const LOCKED = "1200000000000000004";

const bruno = { id: "1100000000000000001", username: "bruno" };
const grace = { id: "1100000000000000002", username: "grace" };
const deployBot = { id: "1100000000000000003", username: "deploys", bot: true };

const newest = snowflakeAt("2026-09-20T10:00:00Z");
const starter = snowflakeAt("2026-09-10T10:00:00Z");
const botPost = snowflakeAt("2026-09-05T10:00:00Z");
const august = snowflakeAt("2026-08-15T10:00:00Z");
const beforeWindow = snowflakeAt("2026-07-01T10:00:00Z");
const placeholder = snowflakeAt("2026-09-10T10:00:00Z", 1);
const firstReply = snowflakeAt("2026-09-11T10:00:00Z");
const secondReply = snowflakeAt("2026-09-12T10:00:00Z");
const staleThread = snowflakeAt("2026-05-01T10:00:00Z");
const post = snowflakeAt("2026-09-02T10:00:00Z");
const postReply = snowflakeAt("2026-09-03T10:00:00Z");
const foldBot = snowflakeAt("2026-09-01T10:00:00Z");
const foldBotChatter = snowflakeAt("2026-09-01T11:00:00Z");
const foldOld = snowflakeAt("2025-01-01T10:00:00Z");
const secret = snowflakeAt("2026-09-14T10:00:00Z");
const secretReply = snowflakeAt("2026-09-15T10:00:00Z");

const channelPages: Readonly<Record<string, Readonly<Record<string, ReadonlyArray<unknown>>>>> = {
  [TEXT]: {
    start: [
      wireMessage({ id: newest, channelId: TEXT, author: grace }),
      wireMessage({
        id: starter,
        channelId: TEXT,
        author: bruno,
        content: "Shall we ship?",
        thread: { id: starter, name: "Release plan" },
      }),
      wireMessage({ id: botPost, channelId: TEXT, author: deployBot }),
    ],
    [botPost]: [
      wireMessage({ id: august, channelId: TEXT, author: bruno }),
      wireMessage({ id: beforeWindow, channelId: TEXT, author: bruno }),
    ],
  },
  [starter]: {
    start: [
      wireMessage({ id: secondReply, channelId: starter, author: bruno }),
      wireMessage({ id: firstReply, channelId: starter, author: grace }),
      wireMessage({
        id: placeholder,
        channelId: starter,
        author: bruno,
        content: "",
        type: 21,
        reference: starter,
      }),
    ],
  },
  [secret]: {
    start: [
      wireMessage({ id: secretReply, channelId: secret, author: grace, content: "Raise for Ada" }),
      wireMessage({ id: secret, channelId: secret, author: bruno, content: "Comp review" }),
    ],
  },
  [post]: {
    start: [
      wireMessage({ id: postReply, channelId: post, author: grace }),
      wireMessage({ id: post, channelId: post, author: bruno, content: "Login fails" }),
    ],
  },
  [FOLD]: {
    start: [
      wireMessage({
        id: foldBotChatter,
        channelId: FOLD,
        author: deployBot,
        content: "Good morning, team",
      }),
      wireMessage({
        id: foldBot,
        channelId: FOLD,
        author: deployBot,
        content: "main deployed to production",
      }),
      wireMessage({ id: foldOld, channelId: FOLD, author: bruno }),
    ],
  },
};

const activeThreads = [
  wireThread({ id: starter, parentId: TEXT, name: "Release plan", lastMessageId: secondReply }),
  wireThread({ id: staleThread, parentId: TEXT, name: "Old", lastMessageId: staleThread }),
  wireThread({ id: post, parentId: FORUM, name: "Cannot log in", lastMessageId: postReply }),
  wireThread({
    id: secret,
    parentId: TEXT,
    name: "Comp review",
    lastMessageId: secretReply,
    messageCount: 2,
    type: 12,
  }),
];

const handler: DiscordStubHandler = ({ method, path, query }): DiscordStubReply => {
  const segments = Array.drop(path.split("/"), 1);

  if (method === "GET" && path === `/guilds/${TEST_GUILD_ID}`) {
    return ok({ id: TEST_GUILD_ID, name: "Acme", roles: [{ id: "1", name: "Mods" }] });
  }
  if (path === `/guilds/${TEST_GUILD_ID}/threads/active`) return ok({ threads: activeThreads });
  if (path.includes("/threads/archived/")) return ok({ threads: [], has_more: false });
  if (path === `/channels/${TEXT}/messages/${starter}`) {
    return ok(
      wireMessage({ id: starter, channelId: TEXT, author: bruno, content: "Shall we ship?" }),
    );
  }

  const [, channelId, resource] = segments;

  if (channelId === LOCKED)
    return { status: 403, body: { message: "Missing Access", code: 50_001 } };
  if (resource === "messages" && channelId !== undefined) {
    return ok(channelPages[channelId]?.[query.get("before") ?? "start"] ?? []);
  }

  return { status: 404, body: { message: `Unexpected ${method} ${path}`, code: 0 } };
};

const testLayer = Layer.mergeAll(
  MemorySchedulingNoop,
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  discordStubLayer(handler),
);

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source: "oauth",
      sourceWorkspaceId: TEST_GUILD_ID,
      windowDays: 90,
      windowStartAt: new Date("2026-08-01T00:00:00Z"),
      windowEndAt: new Date("2026-10-01T00:00:00Z"),
      circlesConfirmedAt: new Date("2026-09-30T00:00:00Z"),
      optionsConfirmedAt: new Date("2026-09-30T00:00:00Z"),
      circlesStatus: "completed",
      extrasStatus: "completed",
      messagesStatus: "running",
      historyChannelsTotal: 3,
      groups: {
        create: {
          id: "group-acme",
          name: "Acme",
          emoji: "💬",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: [
      { importId: IMPORT_ID, sourceChannelId: TEXT, name: "general", groupId: "group-acme" },
      {
        importId: IMPORT_ID,
        sourceChannelId: FORUM,
        name: "help",
        kind: "forum",
        groupId: "group-acme",
      },
      {
        importId: IMPORT_ID,
        sourceChannelId: FOLD,
        name: "deploys",
        decision: "fold",
        groupId: "group-acme",
      },
    ],
  });
  yield* db.chatImportPerson.createMany({
    data: [
      {
        importId: IMPORT_ID,
        sourceUserId: bruno.id,
        displayName: "Bruno",
        matchedMemberId: BRUNO_MEMBER_ID,
        inviteDecision: "existing",
      },
      {
        importId: IMPORT_ID,
        sourceUserId: deployBot.id,
        displayName: "Deploys",
        isBot: true,
        inviteDecision: "excluded",
      },
    ],
  });
});

const archiveRows = (sourceChannelId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatArchiveMessage.findMany({
      where: { importId: IMPORT_ID, sourceChannelId },
      orderBy: { createdAt: "asc" },
    }),
  );

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } }),
);

const crawlCalls = Effect.flatMap(ChatImportSchedulingRecorder, Ref.get).pipe(
  Effect.map(Array.filter(({ job }) => job === "discordCrawlChannel")),
);

describe("runDiscordCrawlChannel", () => {
  it.effect("crawls a channel's window, then its threads, then counts it done", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: TEXT, phase: "messages" });

      const channelRows = yield* archiveRows(TEXT);

      expect(
        Array.map(channelRows, (row) => [row.sourceMessageId, row.kind, row.provider]),
      ).toEqual([
        [august, "message", "discord"],
        [newest, "message", "discord"],
      ]);
      expect(yield* crawlCalls).toEqual([
        { job: "discordCrawlChannel", importId: IMPORT_ID, channelId: TEXT, phase: "threads" },
      ]);
      expect(
        yield* db.chatImportPerson.findUniqueOrThrow({
          where: { importId_sourceUserId: { importId: IMPORT_ID, sourceUserId: grace.id } },
        }),
      ).toMatchObject({ isPlaceholder: true, username: "grace", isBot: false });

      yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: TEXT, phase: "threads" });

      const threadRows = Array.filter(
        yield* archiveRows(TEXT),
        (row) => row.sourceThreadId !== null,
      );

      expect(
        Array.map(threadRows, (row) => [
          row.sourceMessageId,
          row.kind,
          row.sourceThreadId,
          row.threadTitle,
          row.replyCount,
        ]),
      ).toEqual([
        [starter, "threadParent", starter, "Release plan", 2],
        [firstReply, "threadReply", starter, null, 0],
        [secondReply, "threadReply", starter, null, 0],
      ]);
      expect(yield* crawlCalls).toHaveLength(1);

      const channel = yield* db.chatImportChannel.findUniqueOrThrow({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: TEXT } },
      });

      expect(Array.sort(channel.memberSourceIds, Order.string)).toEqual([bruno.id, grace.id]);
      expect(channel.historyCrawledAt).toBeInstanceOf(Date);
      expect(yield* loadImport).toMatchObject({
        historyChannelsDone: 1,
        messagesStatus: "running",
      });

      yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: TEXT, phase: "threads" });

      expect(yield* loadImport).toMatchObject({ historyChannelsDone: 1 });
      expect(yield* crawlCalls).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "crawls forum posts, keeps a fold channel's bot timeline, and completes the history",
    () =>
      Effect.gen(function* () {
        const recorder = yield* ChatImportSchedulingRecorder;

        yield* seed;
        yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: FORUM, phase: "threads" });

        expect(
          Array.map(yield* archiveRows(FORUM), (row) => [
            row.sourceMessageId,
            row.kind,
            row.sourceThreadId,
            row.threadTitle,
          ]),
        ).toEqual([
          [post, "threadParent", post, "Cannot log in"],
          [postReply, "threadReply", post, null],
        ]);

        yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: FOLD, phase: "messages" });

        expect(
          Array.map(yield* archiveRows(FOLD), (row) => [
            row.sourceMessageId,
            row.authorSourceUserId,
            row.outsideWindow,
          ]),
        ).toEqual([
          [foldOld, bruno.id, false],
          [foldBot, deployBot.id, false],
        ]);

        yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: FOLD, phase: "threads" });
        yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: TEXT, phase: "threads" });

        const calls = yield* Ref.get(recorder);

        expect(yield* loadImport).toMatchObject({
          historyChannelsDone: 3,
          messagesStatus: "completed",
        });
        expect(Array.map(calls, ({ job }) => job)).toEqual(
          expect.arrayContaining(["indexArchive"]),
        );
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a channel the bot cannot read and fails the history when the bot is gone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatImportChannel.create({
        data: {
          importId: IMPORT_ID,
          sourceChannelId: LOCKED,
          name: "staff",
          isPrivate: true,
          groupId: "group-acme",
        },
      });
      yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: LOCKED, phase: "messages" });

      expect(yield* archiveRows(LOCKED)).toEqual([]);
      expect(yield* crawlCalls).toEqual([]);
      expect(yield* loadImport).toMatchObject({ historyChannelsDone: 1 });

      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { sourceWorkspaceId: "1000000000000000999" },
      });
      yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: TEXT, phase: "messages" });

      expect(yield* loadImport).toMatchObject({
        status: "failed",
        failureCode: "botRemoved",
        messagesStatus: "failed",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a private thread out of its parent and crawls an opted-in one on its own", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: TEXT, phase: "threads" });

      expect(
        Array.filter(yield* archiveRows(TEXT), (row) => row.sourceThreadId === secret),
      ).toEqual([]);
      expect(yield* archiveRows(secret)).toEqual([]);

      const team = yield* db.team.create({
        data: {
          name: "Comp review",
          emoji: "🔒",
          slug: "comp-review",
          orgId: REINTERSECT_ORG_ID,
          visibility: "private",
        },
      });

      yield* db.chatImportGroup.create({
        data: {
          id: "group-secret",
          importId: IMPORT_ID,
          name: "Comp review",
          emoji: "🔒",
          position: 1,
          confirmed: true,
          teamId: team.id,
        },
      });
      yield* db.chatImportChannel.create({
        data: {
          importId: IMPORT_ID,
          sourceChannelId: secret,
          name: "Comp review",
          kind: "privateThread",
          isPrivate: true,
          sourceParentId: TEXT,
          memberSourceIds: [bruno.id, grace.id],
          groupId: "group-secret",
        },
      });
      yield* runDiscordCrawlChannel({ importId: IMPORT_ID, channelId: secret, phase: "threads" });

      expect(
        Array.map(yield* archiveRows(secret), (row) => [
          row.sourceMessageId,
          row.kind,
          row.sourceThreadId,
          row.teamId,
        ]),
      ).toEqual([
        [secret, "threadParent", secret, team.id],
        [secretReply, "threadReply", secret, team.id],
      ]);

      const thread = yield* db.chatImportChannel.findUniqueOrThrow({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: secret } },
      });

      expect(thread.historyCrawledAt).toBeInstanceOf(Date);
      expect(Array.sort(thread.memberSourceIds, Order.string)).toEqual([bruno.id, grace.id]);
    }).pipe(Effect.provide(testLayer)),
  );
});
