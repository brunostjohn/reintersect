import type { SlackMessageSearch, SlackSearchMatch } from "@reintersect/effect/services";
import type { ChatImportTrackStatus } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SlackApiError,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackTokenInvalidError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Option,
  Redacted,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { PROBE_BATCH, runActivityProbe } from "#chatImport/slack/activityProbe";

const IMPORT_ID = "chat-import-probe";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");

const QUEUED_AT = new Date("2026-09-24T11:00:00.000Z");

const AFTER = "after:2026-08-23";

const WINDOW_START = new Date("2026-08-25T12:00:00.000Z");

class SearchQueries extends Context.Tag("test/SearchQueries")<
  SearchQueries,
  Ref.Ref<ReadonlyArray<string>>
>() {}

type SearchResult = ReturnType<Slack["searchMessages"]>;

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const match = (
  ts: string,
  author: Partial<Pick<SlackSearchMatch, "userId" | "username" | "botId">> = {},
): SlackSearchMatch => ({
  ts,
  channelId: Option.none(),
  userId: Option.none(),
  username: Option.none(),
  botId: Option.none(),
  subtype: Option.none(),
  ...author,
});

const found = (total: number, matches: ReadonlyArray<SlackSearchMatch> = []): SearchResult =>
  Effect.succeed<SlackMessageSearch>({
    total,
    newestTs: Option.map(Array.head(matches), ({ ts }) => ts),
    matches,
    nextCursor: Option.none(),
  });

const slackLayer = (search: (query: string) => SearchResult) =>
  Layer.effect(
    Slack,
    Effect.gen(function* () {
      const queries = yield* SearchQueries;

      return Slack.make({
        ...makeSlackStub(),
        authorizeUrl: () => "",
        exchangeCode: unexpected,
        revokeToken: unexpected,
        teamInfo: unexpected,
        listConversations: () => Stream.dieMessage("Unexpected Slack call"),
        listConversationMembers: unexpected,
        listUsers: () => Stream.dieMessage("Unexpected Slack call"),
        listEmoji: unexpected,
        listBookmarks: unexpected,
        listPins: unexpected,
        postMessage: unexpected,
        searchMessages: ({ query }) =>
          Ref.update(queries, Array.append(query)).pipe(Effect.zipRight(search(query))),
        downloadPrivateFile: unexpected,
        downloadImage: unexpected,
      });
    }),
  ).pipe(Layer.provideMerge(Layer.effect(SearchQueries, Ref.make<ReadonlyArray<string>>([]))));

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = (search: (query: string) => SearchResult) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    EncryptionLayer,
    ChatImportSchedulingTest,
    slackLayer(search),
  );

interface SeedChannel {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly memberCount?: number;
  readonly decision?: "skip";
  readonly skipReason?: "botFeed";
  readonly recentMessageCount?: number;
  readonly sampledMessageCount?: number;
  readonly botMessageCount?: number;
  readonly humanAuthorCount?: number;
  readonly botNames?: Array<string>;
  readonly activityCoveredSince?: Date;
  readonly queuedAt?: Date | null;
  readonly probedAt?: Date;
}

interface SeedImport {
  readonly probeStatus?: ChatImportTrackStatus;
  readonly circlesConfirmedAt?: Date;
  readonly tokenScopes?: string;
}

const seed = Effect.fn("test.seedActivityProbe")(function* (
  channels: ReadonlyArray<SeedChannel>,
  { tokenScopes = "channels:read,groups:read,search:read", ...imported }: SeedImport = {},
) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  yield* TestClock.setTime(NOW);

  const tokenEnvelope = yield* encryption.encryptChatImportToken({
    importId: IMPORT_ID,
    token: Redacted.make("xoxp-probe"),
  });

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      windowDays: 30,
      probeStatus: "queued",
      ...imported,
      private: { create: { tokenEnvelope, tokenScopes } },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: Array.map(channels, ({ queuedAt = QUEUED_AT, probedAt, ...channel }) => ({
      importId: IMPORT_ID,
      ...channel,
      activityProbeQueuedAt: queuedAt,
      activityProbedAt: probedAt ?? null,
    })),
  });
});

const probe = runActivityProbe(IMPORT_ID).pipe(
  Effect.raceFirst(
    TestClock.adjust("1 second").pipe(Effect.zipRight(Effect.yieldNow()), Effect.forever),
  ),
);

const loadState = Effect.gen(function* () {
  const db = yield* PrismaService;
  const queries = yield* SearchQueries;
  const recorder = yield* ChatImportSchedulingRecorder;

  const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
  const channels = yield* db.chatImportChannel.findMany({
    where: { importId: IMPORT_ID },
    orderBy: { sourceChannelId: "asc" },
  });

  return {
    imported,
    channels: new Map(
      Array.map(channels, (channel) => [channel.sourceChannelId, channel] as const),
    ),
    queries: yield* Ref.get(queries),
    scheduled: yield* Ref.get(recorder),
  };
});

describe("runActivityProbe", () => {
  it.effect("records recent activity for queued channels and completes the probe", () =>
    Effect.gen(function* () {
      yield* seed([
        { sourceChannelId: "C1", name: "quiet", memberCount: 2 },
        { sourceChannelId: "C2", name: "general", memberCount: 40 },
        { sourceChannelId: "C3", name: "unqueued", queuedAt: null },
        { sourceChannelId: "C4", name: "probed", probedAt: QUEUED_AT },
      ]);
      yield* probe;

      const { imported, channels, queries, scheduled } = yield* loadState;

      expect(queries).toEqual([`in:#quiet ${AFTER}`, `in:#general ${AFTER}`]);
      expect(channels.get("C2")).toMatchObject({
        recentMessageCount: 42,
        sampledMessageCount: 3,
        botMessageCount: 2,
        humanAuthorCount: 1,
        botNames: ["GitHub"],
        newestMessageAt: new Date("2026-09-21T14:13:20.000Z"),
        activityCoveredSince: WINDOW_START,
      });
      expect(channels.get("C2")?.activityProbedAt?.getTime()).toBeGreaterThanOrEqual(NOW);
      expect(channels.get("C1")).toMatchObject({
        recentMessageCount: 0,
        sampledMessageCount: 0,
        newestMessageAt: null,
        activityCoveredSince: WINDOW_START,
      });
      expect(channels.get("C1")?.activityProbedAt).toBeInstanceOf(Date);
      expect(channels.get("C3")).toMatchObject({
        recentMessageCount: null,
        activityProbedAt: null,
      });
      expect(channels.get("C4")?.recentMessageCount).toBeNull();
      expect(imported.probeStatus).toBe("completed");
      expect(scheduled).toEqual([]);
    }).pipe(
      Effect.provide(
        testLayer((query) =>
          query.startsWith("in:#general")
            ? found(42, [
                match("1790000000.000200", { userId: Option.some("U1") }),
                match("1789990000.000100", {
                  botId: Option.some("B1"),
                  username: Option.some("GitHub"),
                }),
                match("1789980000.000100", { username: Option.some("GitHub") }),
              ])
            : found(0),
        ),
      ),
    ),
  );

  it.effect("gathers authorship for a channel the proposal left in Slack as a feed", () =>
    Effect.gen(function* () {
      yield* seed([
        { sourceChannelId: "C1", name: "alerts-prod", decision: "skip", skipReason: "botFeed" },
      ]);
      yield* probe;

      const { imported, channels, queries } = yield* loadState;

      expect(queries).toEqual([`in:#alerts-prod ${AFTER}`]);
      expect(channels.get("C1")).toMatchObject({
        decision: "skip",
        skipReason: "botFeed",
        recentMessageCount: 12,
        sampledMessageCount: 12,
        botMessageCount: 2,
        humanAuthorCount: 3,
        activityCoveredSince: WINDOW_START,
      });
      expect(channels.get("C1")?.activityProbedAt).toBeInstanceOf(Date);
      expect(imported.probeStatus).toBe("completed");
    }).pipe(
      Effect.provide(
        testLayer(() =>
          found(12, [
            ...Array.makeBy(10, (index) =>
              match(`${1_790_000_000 - index * 60}.000100`, {
                userId: Option.some(`U${(index % 3) + 1}`),
              }),
            ),
            match("1789990000.000100", {
              botId: Option.some("B1"),
              username: Option.some("Sentry"),
            }),
            match("1789980000.000100", {
              botId: Option.some("B1"),
              username: Option.some("Sentry"),
            }),
          ]),
        ),
      ),
    ),
  );

  it.effect("replaces a channel's partial sweep evidence with the fuller probe sample", () =>
    Effect.gen(function* () {
      yield* seed([
        {
          sourceChannelId: "C1",
          name: "deploys",
          recentMessageCount: 3,
          sampledMessageCount: 3,
          botMessageCount: 3,
          humanAuthorCount: 0,
          botNames: ["GitHub"],
          activityCoveredSince: new Date("2026-09-22T12:00:00.000Z"),
        },
      ]);
      yield* probe;

      const { channels } = yield* loadState;

      expect(channels.get("C1")).toMatchObject({
        recentMessageCount: 40,
        sampledMessageCount: 20,
        botMessageCount: 18,
        humanAuthorCount: 1,
        botNames: ["GitHub"],
        activityCoveredSince: WINDOW_START,
      });
    }).pipe(
      Effect.provide(
        testLayer(() =>
          found(
            40,
            Array.makeBy(20, (index) =>
              match(
                `${1_790_000_000 - index * 60}.000100`,
                index < 18
                  ? { botId: Option.some("B1"), username: Option.some("GitHub") }
                  : { userId: Option.some("U1") },
              ),
            ),
          ),
        ),
      ),
    ),
  );

  it.effect("stops without searching once circles are confirmed", () =>
    Effect.gen(function* () {
      yield* seed([{ sourceChannelId: "C1", name: "general" }], {
        probeStatus: "running",
        circlesConfirmedAt: QUEUED_AT,
      });
      yield* probe;

      const { imported, channels, queries, scheduled } = yield* loadState;

      expect(queries).toEqual([]);
      expect(channels.get("C1")?.activityProbedAt).toBeNull();
      expect(imported.probeStatus).toBe("completed");
      expect(scheduled).toEqual([]);
    }).pipe(Effect.provide(testLayer(() => found(1)))),
  );

  it.effect("skips the probe when the stored token cannot search", () =>
    Effect.gen(function* () {
      yield* seed([{ sourceChannelId: "C1", name: "general" }], {
        tokenScopes: "channels:read,groups:read,users:read",
      });
      yield* probe;

      const { imported, channels, queries, scheduled } = yield* loadState;

      expect(queries).toEqual([]);
      expect(channels.get("C1")).toMatchObject({
        recentMessageCount: null,
        activityProbedAt: null,
      });
      expect(imported).toMatchObject({ status: "active", probeStatus: "skipped" });
      expect(scheduled).toEqual([]);
    }).pipe(Effect.provide(testLayer(() => found(1)))),
  );

  it.effect("reschedules after Slack's delay when search is rate limited", () =>
    Effect.gen(function* () {
      yield* seed([
        { sourceChannelId: "C1", name: "general", memberCount: 9 },
        { sourceChannelId: "C2", name: "random", memberCount: 3 },
      ]);
      yield* probe;

      const { imported, channels, scheduled } = yield* loadState;

      expect(channels.get("C1")).toMatchObject({ recentMessageCount: 7 });
      expect(channels.get("C2")?.activityProbedAt).toBeNull();
      expect(imported.probeStatus).toBe("running");
      expect(scheduled).toEqual([
        { job: "probe", importId: IMPORT_ID, continuation: expect.any(Number), delayMs: 45_000 },
      ]);
    }).pipe(
      Effect.provide(
        testLayer((query) =>
          query.startsWith("in:#general")
            ? found(7)
            : Effect.fail(
                new SlackRateLimitedError({ operation: "searchMessages", retryAfterMs: 45_000 }),
              ),
        ),
      ),
    ),
  );

  it.effect("probes in queued order and continues while queued channels remain", () =>
    Effect.gen(function* () {
      const early = Array.makeBy(PROBE_BATCH, (index) => ({
        sourceChannelId: `C${String(index).padStart(2, "0")}`,
        name: `early-${index}`,
        memberCount: PROBE_BATCH - index,
        queuedAt: new Date(QUEUED_AT.getTime() + PROBE_BATCH - index),
      }));
      const late = Array.makeBy(2, (index) => ({
        sourceChannelId: `L${index}`,
        name: `late-${index}`,
        memberCount: 100,
        queuedAt: new Date("2026-09-24T11:30:00.000Z"),
      }));

      yield* seed([...late, ...early]);
      yield* probe;

      const { imported, channels, queries, scheduled } = yield* loadState;

      expect(queries).toEqual(
        Array.makeBy(PROBE_BATCH, (rank) => `in:#early-${PROBE_BATCH - 1 - rank} ${AFTER}`),
      );
      expect(channels.get("L0")?.activityProbedAt).toBeNull();
      expect(channels.get("L1")?.activityProbedAt).toBeNull();
      expect(channels.get("C00")?.recentMessageCount).toBe(3);
      expect(imported.probeStatus).toBe("running");
      expect(scheduled).toEqual([
        { job: "probe", importId: IMPORT_ID, continuation: expect.any(Number) },
      ]);
    }).pipe(Effect.provide(testLayer(() => found(3)))),
  );

  it.effect("marks a channel as unknown when Slack refuses its search", () =>
    Effect.gen(function* () {
      yield* seed([
        { sourceChannelId: "C1", name: "hidden", memberCount: 9 },
        { sourceChannelId: "C2", name: "general", memberCount: 3 },
      ]);
      yield* probe;

      const { imported, channels, queries, scheduled } = yield* loadState;

      expect(queries).toHaveLength(2);
      expect(channels.get("C1")).toMatchObject({ recentMessageCount: null, newestMessageAt: null });
      expect(channels.get("C1")?.activityProbedAt).toBeInstanceOf(Date);
      expect(channels.get("C2")).toMatchObject({ recentMessageCount: 5 });
      expect(imported.probeStatus).toBe("completed");
      expect(scheduled).toEqual([]);
    }).pipe(
      Effect.provide(
        testLayer((query) =>
          query.startsWith("in:#hidden")
            ? Effect.fail(
                new SlackApiError({
                  operation: "searchMessages",
                  cause: new SlackPlatformCause({ code: "channel_not_found" }),
                }),
              )
            : found(5),
        ),
      ),
    ),
  );

  it.effect("fails only the probe when the Slack token is revoked", () =>
    Effect.gen(function* () {
      yield* seed([
        { sourceChannelId: "C1", name: "general", memberCount: 9 },
        { sourceChannelId: "C2", name: "random", memberCount: 3 },
      ]);
      yield* probe;

      const { imported, channels, queries, scheduled } = yield* loadState;

      expect(queries).toHaveLength(1);
      expect(channels.get("C1")?.activityProbedAt).toBeNull();
      expect(imported).toMatchObject({ status: "active", probeStatus: "failed" });
      expect(scheduled).toEqual([]);
    }).pipe(
      Effect.provide(
        testLayer(() =>
          Effect.fail(
            new SlackTokenInvalidError({ operation: "searchMessages", code: "token_revoked" }),
          ),
        ),
      ),
    ),
  );
});
