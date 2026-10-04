import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { msToSnowflake } from "@reintersect/discord-export";
import { DiscordRequestError } from "@reintersect/effect/errors";
import { Discord, DiscordTransport } from "@reintersect/effect/services";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Cause, ConfigProvider, Effect, Layer, Option, Ref, TestClock } from "effect";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { ChatImportDiscordSnapshot } from "#jobs/chatImportDiscordSnapshot";

const IMPORT_ID = "discord-import-snapshot";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");

const CDN = "https://cdn.discordapp.com";

const sf = (iso: string) => msToSnowflake(Date.parse(iso));

const GUILD = sf("2020-01-01T00:00:00.000Z");
const OWNER = sf("2018-01-01T00:00:00.000Z");
const ADA = sf("2018-02-01T00:00:00.000Z");
const GRACE = sf("2018-03-01T00:00:00.000Z");
const GITHUB = sf("2018-04-01T00:00:00.000Z");
const HOOK = sf("2018-05-01T00:00:00.000Z");
const STAFF_ROLE = sf("2019-01-01T00:00:00.000Z");
const ADMIN_ROLE = sf("2019-02-01T00:00:00.000Z");
const CATEGORY = sf("2020-02-01T00:00:00.000Z");
const GENERAL = sf("2020-02-02T00:00:00.000Z");
const NEWS = sf("2020-02-03T00:00:00.000Z");
const IDEAS = sf("2020-02-04T00:00:00.000Z");
const VOICE = sf("2020-02-05T00:00:00.000Z");
const SECRET = sf("2020-02-06T00:00:00.000Z");
const DIRECTORY = sf("2020-02-07T00:00:00.000Z");
const POST_NEW = sf("2026-09-01T00:00:00.000Z");
const POST_REVIVED = sf("2026-08-01T00:00:00.000Z");
const POST_OLD = sf("2026-05-01T00:00:00.000Z");
const GENERAL_THREAD = sf("2026-09-15T00:00:00.000Z");

const wireUser = (id: string, username: string, fields: Record<string, unknown> = {}) => ({
  id,
  username,
  global_name: null,
  avatar: null,
  ...fields,
});

const wireGuild = (approximateMemberCount: number) => ({
  id: GUILD,
  name: "Acme",
  icon: "abc123",
  owner_id: OWNER,
  system_channel_id: GENERAL,
  approximate_member_count: approximateMemberCount,
  roles: [
    { id: GUILD, name: "@everyone", permissions: "1024", position: 0 },
    { id: STAFF_ROLE, name: "Staff", permissions: "0", position: 1 },
    { id: ADMIN_ROLE, name: "Bots", permissions: "8", position: 2, managed: true },
  ],
  emojis: [
    { id: "9001", name: "party", animated: false },
    { id: "9002", name: "dance", animated: true },
  ],
});

const wireChannel = (
  id: string,
  type: number,
  name: string,
  fields: Record<string, unknown> = {},
) => ({
  id,
  type,
  name,
  position: 0,
  ...fields,
});

const CHANNELS = [
  wireChannel(CATEGORY, 4, "Engineering"),
  wireChannel(GENERAL, 0, "general", {
    parent_id: CATEGORY,
    last_message_id: sf("2026-09-20T00:00:00.000Z"),
  }),
  wireChannel(NEWS, 5, "news", { last_message_id: sf("2026-06-01T00:00:00.000Z") }),
  wireChannel(IDEAS, 15, "ideas", { topic: "Share ideas", last_message_id: POST_NEW }),
  wireChannel(VOICE, 2, "Lounge"),
  wireChannel(SECRET, 0, "leads", {
    last_message_id: sf("2026-09-21T00:00:00.000Z"),
    permission_overwrites: [
      { id: GUILD, type: 0, allow: "0", deny: "1024" },
      { id: STAFF_ROLE, type: 0, allow: "1024", deny: "0" },
    ],
  }),
  wireChannel(DIRECTORY, 14, "hubs"),
];

const wireThread = (id: string, parentId: string, fields: Record<string, unknown>) => ({
  id,
  type: 11,
  parent_id: parentId,
  name: `thread ${id}`,
  ...fields,
});

const ACTIVE_THREADS = [
  wireThread(POST_NEW, IDEAS, {
    owner_id: ADA,
    message_count: 3,
    last_message_id: sf("2026-09-10T00:00:00.000Z"),
    thread_metadata: { archived: false },
  }),
  wireThread(GENERAL_THREAD, GENERAL, {
    owner_id: GRACE,
    message_count: 5,
    last_message_id: sf("2026-09-16T00:00:00.000Z"),
    thread_metadata: { archived: false },
  }),
];

const IDEAS_ARCHIVED = {
  threads: [
    wireThread(POST_REVIVED, IDEAS, {
      owner_id: GRACE,
      message_count: 1,
      last_message_id: sf("2026-08-30T00:00:00.000Z"),
      thread_metadata: { archived: true, archive_timestamp: "2026-09-06T00:00:00.000000+00:00" },
    }),
    wireThread(POST_OLD, IDEAS, {
      owner_id: ADA,
      message_count: 9,
      last_message_id: sf("2026-05-02T00:00:00.000Z"),
      thread_metadata: { archived: true, archive_timestamp: "2026-05-09T00:00:00.000000+00:00" },
    }),
  ],
  has_more: true,
};

const MEMBERS = [
  { user: wireUser(OWNER, "owner"), roles: [] },
  { user: wireUser(ADA, "ada", { global_name: "Ada" }), nick: "Ada L.", roles: [STAFF_ROLE] },
  { user: wireUser(GRACE, "grace"), roles: [] },
  { user: wireUser(GITHUB, "GitHub", { bot: true }), roles: [ADMIN_ROLE] },
];

const wireMessage = (iso: string, channelId: string, author: unknown, fields = {}) => ({
  id: sf(iso),
  channel_id: channelId,
  type: 0,
  content: "",
  author,
  timestamp: iso,
  ...fields,
});

const MESSAGES: Readonly<Record<string, ReadonlyArray<unknown>>> = {
  [GENERAL]: [
    wireMessage("2026-09-20T00:00:00.000Z", GENERAL, wireUser(ADA, "ada", { global_name: "Ada" })),
    wireMessage("2026-09-19T00:00:00.000Z", GENERAL, wireUser(HOOK, "Deploys"), {
      webhook_id: HOOK,
    }),
    wireMessage("2026-09-18T00:00:00.000Z", GENERAL, wireUser(GITHUB, "GitHub", { bot: true })),
    wireMessage("2026-09-17T00:00:00.000Z", GENERAL, wireUser(GRACE, "grace"), { type: 7 }),
    wireMessage("2026-08-01T00:00:00.000Z", GENERAL, wireUser(GRACE, "grace")),
  ],
  [SECRET]: [wireMessage("2026-09-21T00:00:00.000Z", SECRET, wireUser(ADA, "ada"))],
};

type MakeRequest = DiscordTransport["makeRequest"];

const reply = (status: number, body: unknown) => {
  const response = new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

  return {
    body: null,
    bodyUsed: false,
    headers: response.headers,
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    arrayBuffer: () => response.arrayBuffer(),
    json: () => response.json(),
    text: () => response.text(),
  };
};

interface FakeDiscordOptions {
  readonly approximateMemberCount?: number;
  readonly guildMissing?: boolean;
}

const route = (
  path: string,
  { approximateMemberCount = 4, guildMissing = false }: FakeDiscordOptions,
) => {
  const api = "/api/v10";

  if (guildMissing && path.startsWith(`${api}/guilds/`)) {
    return reply(404, { message: "Unknown Guild", code: 10_004 });
  }
  if (path === `${api}/guilds/${GUILD}`) return reply(200, wireGuild(approximateMemberCount));
  if (path === `${api}/guilds/${GUILD}/channels`) return reply(200, CHANNELS);
  if (path === `${api}/guilds/${GUILD}/threads/active`) {
    return reply(200, { threads: ACTIVE_THREADS, members: [] });
  }
  if (path === `${api}/guilds/${GUILD}/members`) return reply(200, MEMBERS);
  if (path === `${api}/channels/${IDEAS}/threads/archived/public`)
    return reply(200, IDEAS_ARCHIVED);
  if (path.includes("/threads/archived/")) return reply(200, { threads: [], has_more: false });

  const messages = /^\/api\/v10\/channels\/(\d+)\/messages$/.exec(path);

  return reply(200, MESSAGES[messages?.[1] ?? ""] ?? []);
};

const fakeDiscord = (options: FakeDiscordOptions = {}) => {
  const sent: Array<string> = [];
  const makeRequest: MakeRequest = (url) => {
    sent.push(url);

    return Promise.resolve(route(new URL(url).pathname, options));
  };

  return { sent, makeRequest };
};

const BOT_CONFIG: ReadonlyArray<readonly [string, string]> = [
  ["DISCORD_IMPORT_CLIENT_ID", "client-1"],
  ["DISCORD_IMPORT_CLIENT_SECRET", "client-secret"],
  ["DISCORD_IMPORT_BOT_TOKEN", "bot-token"],
];

const testLayer = (makeRequest: MakeRequest, config = BOT_CONFIG) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    ChatImportSchedulingTest,
    Discord.DefaultWithoutDependencies.pipe(
      Layer.provide(Layer.succeed(DiscordTransport, DiscordTransport.make({ makeRequest }))),
      Layer.provide(Layer.setConfigProvider(ConfigProvider.fromMap(new Map(config)))),
    ),
  );

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* TestClock.setTime(NOW);
  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "discord",
      source: "oauth",
      sourceWorkspaceId: GUILD,
      windowDays: 30,
      snapshotStatus: "queued",
    },
  });
});

const runSnapshot = ChatImportDiscordSnapshot.run({ importId: IMPORT_ID }, Option.none());

const loadChannels = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.chatImportChannel.findMany({
    where: { importId: IMPORT_ID },
    orderBy: { sourceChannelId: "asc" },
  });
});

const happyDiscord = fakeDiscord();

const overCapDiscord = fakeDiscord({ approximateMemberCount: 20_000 });

describe("ChatImportDiscordSnapshot", () => {
  it.effect("reads the server, stores the snapshot and queues the circle proposal", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.chatImport.findUniqueOrThrow({
        where: { id: IMPORT_ID },
        include: { private: true },
      });
      const channels = yield* loadChannels;
      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceUserId: "asc" },
      });

      expect(imported).toMatchObject({
        sourceWorkspaceName: "Acme",
        sourceWorkspaceIconUrl: `${CDN}/icons/${GUILD}/abc123.png?size=256`,
        snapshotStatus: "completed",
        proposalStatus: "queued",
        wizardStep: "circles",
        channelCount: 5,
        personCount: 3,
        customEmojiCount: 2,
      });
      expect(imported.private?.emojiManifest).toEqual({
        party: `${CDN}/emojis/9001.png`,
        dance: `${CDN}/emojis/9002.gif`,
      });
      expect(
        Array.map(channels, (channel) => ({
          id: channel.sourceChannelId,
          kind: channel.kind,
          name: channel.name,
          categoryName: channel.categoryName,
          isGeneral: channel.isGeneral,
          isPrivate: channel.isPrivate,
          memberSourceIds: channel.memberSourceIds,
          membersUnknown: channel.membersUnknown,
        })),
      ).toEqual([
        {
          id: GENERAL,
          kind: "text",
          name: "general",
          categoryName: "Engineering",
          isGeneral: true,
          isPrivate: false,
          memberSourceIds: [ADA, GRACE],
          membersUnknown: false,
        },
        {
          id: NEWS,
          kind: "announcement",
          name: "news",
          categoryName: null,
          isGeneral: false,
          isPrivate: false,
          memberSourceIds: [],
          membersUnknown: true,
        },
        {
          id: IDEAS,
          kind: "forum",
          name: "ideas",
          categoryName: null,
          isGeneral: false,
          isPrivate: false,
          memberSourceIds: [ADA, GRACE],
          membersUnknown: false,
        },
        {
          id: VOICE,
          kind: "voice",
          name: "Lounge",
          categoryName: null,
          isGeneral: false,
          isPrivate: false,
          memberSourceIds: [],
          membersUnknown: true,
        },
        {
          id: SECRET,
          kind: "text",
          name: "leads",
          categoryName: null,
          isGeneral: false,
          isPrivate: true,
          memberSourceIds: [OWNER, ADA],
          membersUnknown: false,
        },
      ]);
      expect(channels[0]).toMatchObject({
        sourceParentId: CATEGORY,
        sourceCreatedAt: new Date("2020-02-02T00:00:00.000Z"),
        recentMessageCount: 8,
        sampledMessageCount: 3,
        botMessageCount: 2,
        humanAuthorCount: 1,
        botNames: ["Deploys", "GitHub"],
        newestMessageAt: new Date("2026-09-20T00:00:00.000Z"),
        activityCoveredSince: new Date("2020-02-02T00:00:00.000Z"),
        postCount: null,
      });
      expect(channels[1]).toMatchObject({
        recentMessageCount: 0,
        sampledMessageCount: 0,
        newestMessageAt: new Date("2026-06-01T00:00:00.000Z"),
      });
      expect(channels[2]).toMatchObject({
        topic: "Share ideas",
        recentMessageCount: 5,
        sampledMessageCount: null,
        botMessageCount: null,
        humanAuthorCount: null,
        postCount: 2,
        newestMessageAt: new Date("2026-09-10T00:00:00.000Z"),
      });
      expect(channels[4]).toMatchObject({ recentMessageCount: 1, humanAuthorCount: 1 });
      expect(
        Array.map(
          people,
          ({ sourceUserId, displayName, username, isBot, isAdmin, inviteDecision }) => ({
            sourceUserId,
            displayName,
            username,
            isBot,
            isAdmin,
            inviteDecision,
          }),
        ),
      ).toEqual([
        {
          sourceUserId: OWNER,
          displayName: "owner",
          username: "owner",
          isBot: false,
          isAdmin: true,
          inviteDecision: "skip",
        },
        {
          sourceUserId: ADA,
          displayName: "Ada L.",
          username: "ada",
          isBot: false,
          isAdmin: false,
          inviteDecision: "skip",
        },
        {
          sourceUserId: GRACE,
          displayName: "grace",
          username: "grace",
          isBot: false,
          isAdmin: false,
          inviteDecision: "skip",
        },
        {
          sourceUserId: GITHUB,
          displayName: "GitHub",
          username: "GitHub",
          isBot: true,
          isAdmin: true,
          inviteDecision: "excluded",
        },
      ]);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "proposal", importId: IMPORT_ID, request: 0 },
        {
          job: "memberSuggestions",
          importId: IMPORT_ID,
          run: expect.stringMatching(/^snapshot-\d+$/),
        },
      ]);

      const requested = Array.map(happyDiscord.sent, (url) => new URL(url));

      expect(Array.filter(requested, ({ search }) => search.includes("before="))).toEqual([]);
      expect(
        Array.filter(requested, ({ pathname }) => pathname.endsWith("/messages")).map(
          ({ pathname }) => pathname,
        ),
      ).toEqual(
        expect.arrayContaining([
          `/api/v10/channels/${GENERAL}/messages`,
          `/api/v10/channels/${SECRET}/messages`,
        ]),
      );
      expect(
        Array.filter(requested, ({ pathname }) => pathname.endsWith("/messages")),
      ).toHaveLength(2);

      yield* runSnapshot;

      expect(yield* Ref.get(recorder)).toHaveLength(2);
    }).pipe(Effect.provide(testLayer(happyDiscord.makeRequest))),
  );

  it.effect("takes people from the sampled authors when the server is too large to list", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const channels = yield* loadChannels;
      const people = yield* db.chatImportPerson.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { sourceUserId: "asc" },
        select: { sourceUserId: true, isBot: true },
      });

      expect(imported).toMatchObject({ snapshotStatus: "completed", personCount: 2 });
      expect(people).toEqual([
        { sourceUserId: ADA, isBot: false },
        { sourceUserId: GRACE, isBot: false },
        { sourceUserId: GITHUB, isBot: true },
        { sourceUserId: HOOK, isBot: true },
      ]);
      expect(channels[4]).toMatchObject({
        isPrivate: true,
        memberSourceIds: [],
        membersUnknown: true,
      });
      expect(Array.some(overCapDiscord.sent, (url) => url.includes("/members"))).toBe(false);
    }).pipe(Effect.provide(testLayer(overCapDiscord.makeRequest))),
  );

  it.effect("fails the import when the bot was removed from the server", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "botRemoved",
        snapshotStatus: "failed",
        wizardStep: "connect",
      });
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer(fakeDiscord({ guildMissing: true }).makeRequest))),
  );

  it.effect("fails the import as internal when the bot token is not configured", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* runSnapshot;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({ status: "failed", failureCode: "internal" });
    }).pipe(Effect.provide(testLayer(fakeDiscord().makeRequest, []))),
  );

  it.effect("records the provider failure when the job runs out of attempts", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport;
      yield* ChatImportDiscordSnapshot.onFinalFailure?.(
        { importId: IMPORT_ID },
        Cause.fail(
          new DiscordRequestError({
            operation: "messages",
            reason: "unavailable",
            status: 502,
            code: null,
          }),
        ),
      ) ?? Effect.void;

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported).toMatchObject({
        status: "failed",
        failedStage: "snapshot",
        failureCode: "providerUnavailable",
        snapshotStatus: "failed",
      });
    }).pipe(Effect.provide(testLayer(fakeDiscord().makeRequest))),
  );
});
