import type { SlackBookmark } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SlackApiError,
  SlackHttpStatusCause,
  SlackRateLimitedError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { makeSlackStub, S3TestLayer } from "@reintersect/effect/test";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Option,
  Order,
  pipe,
  Redacted,
  Ref,
  Stream,
  TestClock,
} from "effect";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { EXTRAS_CHANNELS_PER_RUN, runChatImportExtras } from "#chatImport/slack/extras";
import { ImageTransformScheduler } from "#services/imageTransformScheduling";

const IMPORT_ID = "chat-import-extras-cursor";

const GROUP_ID = "extras-cursor-group";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");

type ChannelCall = "bookmarks" | "pins";

interface SlackCall {
  readonly call: ChannelCall;
  readonly channelId: string;
  readonly phase: "start" | "end";
}

class SlackCalls extends Context.Tag("test/SlackCalls")<
  SlackCalls,
  Ref.Ref<ReadonlyArray<SlackCall>>
>() {}

interface ChannelResponses {
  readonly bookmarks?: (channelId: string) => ReturnType<Slack["listBookmarks"]>;
  readonly pins?: (channelId: string) => ReturnType<Slack["listPins"]>;
}

const unexpected = () => Effect.dieMessage("Unexpected Slack call");

const link = (id: string): SlackBookmark => ({
  id,
  title: `Runbook ${id}`,
  link: Option.some(`https://example.test/${id}`),
  emoji: Option.none(),
  iconUrl: Option.none(),
  type: "link",
});

const rateLimited = (retryAfterMs: number) =>
  Effect.fail(new SlackRateLimitedError({ operation: "pinsList", retryAfterMs }));

const slackLayer = ({
  bookmarks = () => Effect.succeed([]),
  pins = () => Effect.succeed([]),
}: ChannelResponses) =>
  Layer.effect(
    Slack,
    Effect.gen(function* () {
      const calls = yield* SlackCalls;

      const traced = <A, E>(call: ChannelCall, channelId: string, response: Effect.Effect<A, E>) =>
        Ref.update(calls, Array.append<SlackCall>({ call, channelId, phase: "start" })).pipe(
          Effect.zipRight(Effect.yieldNow()),
          Effect.zipRight(response),
          Effect.ensuring(
            Ref.update(calls, Array.append<SlackCall>({ call, channelId, phase: "end" })),
          ),
        );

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
        listBookmarks: ({ channelId }) => traced("bookmarks", channelId, bookmarks(channelId)),
        listPins: ({ channelId }) => traced("pins", channelId, pins(channelId)),
        postMessage: unexpected,
        searchMessages: unexpected,
        downloadPrivateFile: unexpected,
        downloadImage: unexpected,
      });
    }),
  ).pipe(Layer.provideMerge(Layer.effect(SlackCalls, Ref.make<ReadonlyArray<SlackCall>>([]))));

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const testLayer = (responses: ChannelResponses) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    EncryptionLayer,
    S3TestLayer,
    Layer.succeed(ImageTransformScheduler, { scheduleTransform: () => Effect.void }),
    ChatImportSchedulingTest,
    slackLayer(responses),
  );

interface SeedOptions {
  readonly channelIds: ReadonlyArray<string>;
  readonly extrasCursor?: string;
}

const seed = Effect.fn("test.seedExtrasCursor")(function* ({
  channelIds,
  extrasCursor,
}: SeedOptions) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  yield* TestClock.setTime(NOW);

  const tokenEnvelope = yield* encryption.encryptChatImportToken({
    importId: IMPORT_ID,
    token: Redacted.make("xoxp-extras"),
  });

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "oauth",
      extrasStatus: "queued",
      includeEmoji: false,
      extrasCursor,
      private: { create: { tokenEnvelope } },
      groups: {
        create: [{ id: GROUP_ID, name: "Ops", emoji: "🛠️", position: 0, teamId: BRUNO_TEAM_ID }],
      },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: Array.map(channelIds, (sourceChannelId) => ({
      importId: IMPORT_ID,
      sourceChannelId,
      name: sourceChannelId.toLowerCase(),
      groupId: GROUP_ID,
    })),
  });
});

const loadState = Effect.gen(function* () {
  const db = yield* PrismaService;
  const calls = yield* SlackCalls;
  const recorder = yield* ChatImportSchedulingRecorder;

  const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
  const channels = yield* db.chatImportChannel.findMany({
    where: { importId: IMPORT_ID },
    select: { sourceChannelId: true, pinnedMessageIds: true },
  });
  const slackCalls = yield* Ref.get(calls);

  return {
    imported,
    pins: new Map(
      Array.map(
        channels,
        ({ sourceChannelId, pinnedMessageIds }) => [sourceChannelId, pinnedMessageIds] as const,
      ),
    ),
    calls: slackCalls,
    started: pipe(
      slackCalls,
      Array.filter(({ phase }) => phase === "start"),
      Array.map(({ call, channelId }) => `${call}:${channelId}`),
      Array.sort(Order.string),
    ),
    scheduled: yield* Ref.get(recorder),
  };
});

const run = runChatImportExtras(IMPORT_ID);

const awaitCircles = (circlesStatus: "queued" | "running" | "failed") =>
  Effect.flatMap(PrismaService, (db) =>
    Effect.zipRight(
      db.chatImportGroup.update({ where: { id: GROUP_ID }, data: { teamId: null } }),
      db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { circlesConfirmedAt: new Date(NOW), circlesStatus },
      }),
    ),
  );

describe("runChatImportExtras", () => {
  it.effect("resumes after the saved cursor and completes at the last channel", () =>
    Effect.gen(function* () {
      yield* seed({ channelIds: ["C1", "C2", "C3"], extrasCursor: "C1" });
      yield* run;

      const { imported, pins, started, scheduled } = yield* loadState;

      expect(started).toEqual(["bookmarks:C2", "bookmarks:C3", "pins:C2", "pins:C3"]);
      expect(imported).toMatchObject({
        extrasStatus: "completed",
        extrasCursor: "C3",
        bookmarksImported: 1,
      });
      expect(pins.get("C3")).toEqual(["3.3"]);
      expect(scheduled).toEqual([]);
    }).pipe(
      Effect.provide(
        testLayer({
          bookmarks: (channelId) => Effect.succeed(channelId === "C2" ? [link("Bk2")] : []),
          pins: (channelId) => Effect.succeed(channelId === "C3" ? ["3.3"] : []),
        }),
      ),
    ),
  );

  it.effect("bounds each run and continues in a fresh job until the last channel", () =>
    Effect.gen(function* () {
      const channelIds = Array.makeBy(
        EXTRAS_CHANNELS_PER_RUN + 2,
        (index) => `C${String(index + 1).padStart(3, "0")}`,
      );

      yield* seed({ channelIds });
      yield* run;

      const first = yield* loadState;

      expect(first.imported).toMatchObject({
        extrasStatus: "running",
        extrasCursor: channelIds[EXTRAS_CHANNELS_PER_RUN - 1],
      });
      expect(Array.filter(first.started, (call) => call.startsWith("pins:"))).toEqual(
        Array.map(Array.take(channelIds, EXTRAS_CHANNELS_PER_RUN), (id) => `pins:${id}`),
      );
      expect(first.scheduled).toEqual([{ job: "extras", importId: IMPORT_ID, continuation: NOW }]);

      yield* run;

      const second = yield* loadState;

      expect(second.imported).toMatchObject({
        extrasStatus: "completed",
        extrasCursor: channelIds[channelIds.length - 1],
      });
      expect(Array.filter(second.started, (call) => call.startsWith("pins:"))).toEqual(
        Array.map(channelIds, (id) => `pins:${id}`),
      );
      expect(second.scheduled).toHaveLength(1);
    }).pipe(Effect.provide(testLayer({}))),
  );

  it.effect("keeps the cursor at the last finished channel and waits out a rate limit", () =>
    Effect.gen(function* () {
      yield* seed({ channelIds: ["C1", "C2", "C3"] });
      yield* run;

      const { imported, pins, started, scheduled } = yield* loadState;

      expect(imported).toMatchObject({
        status: "active",
        failureCode: null,
        extrasStatus: "running",
        extrasCursor: "C1",
      });
      expect(pins.get("C1")).toEqual(["1.1"]);
      expect(started).not.toContain("pins:C3");
      expect(started).not.toContain("bookmarks:C3");
      expect(scheduled).toEqual([
        { job: "extras", importId: IMPORT_ID, delayMs: 90_000, continuation: NOW },
      ]);
    }).pipe(
      Effect.provide(
        testLayer({
          pins: (channelId) => (channelId === "C2" ? rateLimited(90_000) : Effect.succeed(["1.1"])),
        }),
      ),
    ),
  );

  it.effect("asks Slack for a channel's bookmarks and pins at the same time", () =>
    Effect.gen(function* () {
      yield* seed({ channelIds: ["C1"] });
      yield* run;

      const { calls } = yield* loadState;

      expect(Array.map(calls, ({ phase }) => phase)).toEqual(["start", "start", "end", "end"]);
    }).pipe(Effect.provide(testLayer({}))),
  );

  it.effect("skips a channel extra Slack cannot serve and keeps going", () =>
    Effect.gen(function* () {
      yield* seed({ channelIds: ["C1", "C2"] });
      yield* run;

      const { imported, pins, scheduled } = yield* loadState;

      expect(imported).toMatchObject({
        extrasStatus: "completed",
        extrasCursor: "C2",
        bookmarksImported: 1,
      });
      expect(pins.get("C1")).toEqual(["1.1"]);
      expect(scheduled).toEqual([]);
    }).pipe(
      Effect.provide(
        testLayer({
          bookmarks: (channelId) =>
            channelId === "C1"
              ? Effect.fail(
                  new SlackApiError({
                    operation: "bookmarksList",
                    cause: new SlackHttpStatusCause({ status: 503 }),
                  }),
                )
              : Effect.succeed([link("Bk2")]),
          pins: (channelId) => Effect.succeed(channelId === "C1" ? ["1.1"] : []),
        }),
      ),
    ),
  );

  it.effect.each(["queued", "running", "failed"] as const)(
    "waits without touching the import while circle creation is %s",
    (circlesStatus) =>
      Effect.gen(function* () {
        yield* seed({ channelIds: ["C1"] });
        yield* awaitCircles(circlesStatus);

        const before = yield* loadState;

        yield* run;

        const { imported, calls, scheduled } = yield* loadState;

        expect(calls).toEqual([]);
        expect(scheduled).toEqual([]);
        expect(imported).toMatchObject({ extrasStatus: "queued", extrasCursor: null });
        expect(imported.updatedAt).toEqual(before.imported.updatedAt);
      }).pipe(Effect.provide(testLayer({}))),
  );

  it.effect("imports the channels of newly created circles once circle creation completes", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({ channelIds: ["C1"] });
      yield* awaitCircles("running");
      yield* run;
      yield* db.chatImportGroup.update({
        where: { id: GROUP_ID },
        data: { teamId: BRUNO_TEAM_ID },
      });
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { circlesStatus: "completed" },
      });
      yield* run;

      const { imported, pins, started } = yield* loadState;

      expect(started).toEqual(["bookmarks:C1", "pins:C1"]);
      expect(imported).toMatchObject({
        extrasStatus: "completed",
        extrasCursor: "C1",
        bookmarksImported: 1,
      });
      expect(pins.get("C1")).toEqual(["1.1"]);
    }).pipe(
      Effect.provide(
        testLayer({
          bookmarks: () => Effect.succeed([link("Bk1")]),
          pins: () => Effect.succeed(["1.1"]),
        }),
      ),
    ),
  );

  it.effect("leaves a bookmark alone once an overlapping run linked it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed({ channelIds: ["C1"] });

      const rival = yield* db.teamBookmark.create({
        data: {
          teamId: BRUNO_TEAM_ID,
          kind: "link",
          name: "Runbook Bk1",
          href: "https://example.test/Bk1",
          position: "a0",
        },
      });

      yield* Effect.flatMap(PrismaService, (base) =>
        run.pipe(
          Effect.provideService(PrismaService, {
            ...base,
            chatImportBookmark: {
              ...base.chatImportBookmark,
              findMany: (args: Parameters<typeof base.chatImportBookmark.findMany>[0]) =>
                base.chatImportBookmark.findMany(args).pipe(
                  Effect.tap(() =>
                    base.chatImportBookmark.updateMany({
                      where: { importId: IMPORT_ID },
                      data: { teamBookmarkId: rival.id },
                    }),
                  ),
                ),
            },
          } as unknown as PrismaService),
        ),
      );

      const linked = yield* db.teamBookmark.findMany({
        where: { teamId: BRUNO_TEAM_ID, href: "https://example.test/Bk1" },
        select: { id: true },
      });
      const { imported } = yield* loadState;

      expect(linked).toEqual([{ id: rival.id }]);
      expect(imported).toMatchObject({ extrasStatus: "completed", bookmarksImported: 1 });
    }).pipe(Effect.provide(testLayer({ bookmarks: () => Effect.succeed([link("Bk1")]) }))),
  );
});
