import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import {
  ChatImportStateError,
  SlackApiError,
  SlackBotMissingError,
  SlackPlatformCause,
} from "@reintersect/effect/errors";
import { connectJoinUrl } from "@reintersect/effect/schema";
import { AgentEnvironmentEncryption, Slack } from "@reintersect/effect/services";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { shareUrl } from "@reintersect/effect/utils";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Array, Clock, Effect, Exit, Layer, Option, Redacted } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { announceSlackImport } from "./announce";

const paid = new Paid({
  paid: true,
  org: { id: REINTERSECT_ORG_ID, name: "Reintersect" },
  member: {
    id: AUSTIN_MEMBER_ID,
    role: "owner",
    userId: AUSTIN_USER_ID,
    organizationId: REINTERSECT_ORG_ID,
    createdAt: new Date(0),
  },
  session: { userId: AUSTIN_USER_ID, activeOrganizationId: REINTERSECT_ORG_ID },
  user: { id: AUSTIN_USER_ID, email: "austin@example.com" },
});

const platformFailure = (code: string) =>
  new SlackApiError({ operation: "chatPostMessage", cause: new SlackPlatformCause({ code }) });

const makeSlack = () => {
  const posts: { channelId: string; text: string; token: string }[] = [];

  const failures: Record<string, SlackApiError> = {
    C_OUTSIDE: platformFailure("not_in_channel"),
    C_OLD: platformFailure("is_archived"),
    C_LOCKED: platformFailure("restricted_action"),
    C_BROKEN: platformFailure("fatal_error"),
    C_PARTNER_OUTSIDE: platformFailure("not_in_channel"),
  };

  const layer = Layer.mergeAll(
    Layer.succeed(Slack, {
      postMessage: ({
        token,
        channelId,
        text,
      }: {
        token: Redacted.Redacted;
        channelId: string;
        text: string;
      }) => {
        const failure = failures[channelId];

        if (failure) return Effect.fail(failure);

        posts.push({ channelId, text, token: String(Redacted.value(token)) });

        return Effect.succeed({ ts: "1.0" });
      },
    } as unknown as Slack),
    Layer.succeed(AgentEnvironmentEncryption, {
      decryptChatImportToken: ({ envelope }: { envelope: string }) =>
        Effect.succeed(Redacted.make(`token-for-${envelope}`)),
      decryptChatImportBotToken: ({ envelope }: { envelope: string }) =>
        Effect.succeed(Redacted.make(`bot-token-for-${envelope}`)),
    } as unknown as AgentEnvironmentEncryption),
  );

  return { posts, layer };
};

const testLayer = (slack: Layer.Layer<Slack | AgentEnvironmentEncryption>) =>
  Layer.mergeAll(
    PrismaService.Default.pipe(
      Layer.provide(
        createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
      ),
    ),
    AnalyticsTestLayer,
    slack,
  );

const BOT_TOKEN = "bot-token-for-bot-envelope";

const USER_TOKEN = "token-for-envelope";

const seedImportHolding = Effect.fn("test.seedImportHolding")(function* (
  botTokenEnvelope: string | null,
) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      provider: "slack",
      source: "oauth",
      wizardStep: "announce",
      slackBotConnected: botTokenEnvelope !== null,
      private: { create: { tokenEnvelope: "envelope", botTokenEnvelope } },
    },
  });
  const channels = yield* Effect.forEach(
    ["C_GENERAL", "C_OUTSIDE", "C_OLD", "C_LOCKED", "C_BROKEN"],
    (sourceChannelId) =>
      db.chatImportChannel.create({
        data: { importId: chatImport.id, sourceChannelId, name: sourceChannelId.toLowerCase() },
      }),
  );

  return { importId: chatImport.id, channelIds: channels.map(({ id }) => id) };
});

const seedImport = seedImportHolding("bot-envelope");

describe("announceSlackImport", () => {
  it.effect("skips the announcement when no channel is chosen", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId } = yield* seedImport;

      expect(
        yield* announceSlackImport({ importId, channelIds: [], partnerChannelIds: [], text: "Hi" }),
      ).toStrictEqual({ results: [] });

      const row = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });

      expect(row).toMatchObject({ wizardStep: "extras", announcedAt: null });
      expect(slack.posts).toStrictEqual([]);
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("posts sequentially and maps each Slack refusal to an outcome", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId, channelIds } = yield* seedImport;
      const [general, outside, old, locked, broken] = channelIds;

      const { results } = yield* announceSlackImport({
        importId,
        channelIds: [...channelIds, "unknown"],
        partnerChannelIds: [],
        text: "We're moving to Reintersect.",
      });

      expect(results).toStrictEqual([
        { channelId: general, outcome: "posted" },
        { channelId: outside, outcome: "not_in_channel" },
        { channelId: old, outcome: "is_archived" },
        { channelId: locked, outcome: "restricted" },
        { channelId: broken, outcome: "failed" },
        { channelId: "unknown", outcome: "failed" },
      ]);
      expect(slack.posts).toHaveLength(1);
      expect(slack.posts[0]).toMatchObject({ channelId: "C_GENERAL", token: BOT_TOKEN });
      expect(slack.posts[0]?.text.startsWith("We're moving to Reintersect.\n\n")).toBe(true);

      const row = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });

      expect(row.wizardStep).toBe("extras");
      expect(row.announcedAt).not.toBeNull();

      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_announced",
      );

      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: importId,
        provider: "slack",
        channels: 1,
        failed_channels: 5,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("stays on the step when every channel refuses the post", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId, channelIds } = yield* seedImport;

      const { results } = yield* announceSlackImport({
        importId,
        channelIds: channelIds.slice(1, 2),
        partnerChannelIds: [],
        text: "Hello",
      });

      expect(results).toStrictEqual([{ channelId: channelIds[1], outcome: "not_in_channel" }]);
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "announce",
        announcedAt: null,
      });
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("posts once when the announcement is submitted twice", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId, channelIds } = yield* seedImport;
      const payload = {
        importId,
        channelIds: channelIds.slice(0, 1),
        partnerChannelIds: [],
        text: "Hello",
      };

      const [first, second] = yield* Effect.all(
        [announceSlackImport(payload), announceSlackImport(payload)],
        { concurrency: 2 },
      );
      const replay = yield* announceSlackImport(payload);

      expect([first.results, second.results]).toContainEqual([
        { channelId: channelIds[0], outcome: "posted" },
      ]);
      expect([first.results, second.results]).toContainEqual([]);
      expect(replay).toStrictEqual({ results: [] });
      expect(slack.posts).toHaveLength(1);
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "extras",
      });
      expect(
        (yield* posthog.getCapturedEvents).filter(({ event }) => event === "import_announced"),
      ).toHaveLength(1);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("never moves the wizard back to extras from a later step", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId, channelIds } = yield* seedImport;

      yield* db.chatImport.update({ where: { id: importId }, data: { wizardStep: "export" } });

      yield* announceSlackImport({ importId, channelIds: [], partnerChannelIds: [], text: "Hi" });
      yield* announceSlackImport({
        importId,
        channelIds: channelIds.slice(0, 1),
        partnerChannelIds: [],
        text: "Hi",
      });

      expect(slack.posts).toHaveLength(1);
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "export",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("asks for the app before claiming when the import holds no bot token", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId, channelIds } = yield* seedImportHolding(null);

      const exit = yield* Effect.exit(
        announceSlackImport({
          importId,
          channelIds: channelIds.slice(0, 1),
          partnerChannelIds: [],
          text: "Hello",
        }),
      );

      expect(exit).toStrictEqual(Exit.fail(new SlackBotMissingError()));
      expect(slack.posts).toStrictEqual([]);
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "announce",
        announcedAt: null,
      });
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("skips the announcement without a bot token", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId } = yield* seedImportHolding(null);

      yield* announceSlackImport({ importId, channelIds: [], partnerChannelIds: [], text: "Hi" });

      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "extras",
        announcedAt: null,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("needs a Slack connection to post", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* db.chatImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          provider: "slack",
          source: "export",
          wizardStep: "announce",
        },
      });

      const exit = yield* Effect.exit(
        announceSlackImport({
          importId: chatImport.id,
          channelIds: ["any"],
          partnerChannelIds: [],
          text: "Hello",
        }),
      );

      expect(exit).toStrictEqual(Exit.fail(new ChatImportStateError({ expected: "connected" })));
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("refuses an import from another provider", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const chatImport = yield* db.chatImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          activeOrganizationId: REINTERSECT_ORG_ID,
          provider: "discord",
          source: "oauth",
          wizardStep: "announce",
        },
      });

      const exit = yield* Effect.exit(
        announceSlackImport({
          importId: chatImport.id,
          channelIds: ["any"],
          partnerChannelIds: [],
          text: "Hello",
        }),
      );

      expect(exit).toStrictEqual(Exit.fail(new ChatImportStateError({ expected: "slack" })));
      expect(slack.posts).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });
});

const DAY_MS = 86_400_000;

interface SeedPartnerChannelOptions {
  readonly importId: string;
  readonly sourceChannelId: string;
  readonly connection: Option.Option<"pending" | "active">;
  readonly invitePostedAt?: Date;
}

const seedPartnerChannel = Effect.fn("test.seedPartnerChannel")(function* ({
  importId,
  sourceChannelId,
  connection,
  invitePostedAt,
}: SeedPartnerChannelOptions) {
  const db = yield* PrismaService;

  const teamId = createId();
  const connectionId = createId();

  yield* db.team.create({
    data: {
      id: teamId,
      name: sourceChannelId,
      emoji: "🤝",
      slug: `partner-${teamId}`,
      orgId: REINTERSECT_ORG_ID,
      external: true,
    },
  });

  const group = yield* db.chatImportGroup.create({
    data: {
      importId,
      name: sourceChannelId,
      emoji: "🤝",
      position: 0,
      confirmed: true,
      createSlug: `partner-${teamId}`,
      teamId,
      channels: {
        create: {
          importId,
          sourceChannelId,
          name: sourceChannelId.toLowerCase(),
          sharedWithTeamIds: ["TPARTNER"],
          reconnectAfterImport: true,
          connectInvitePostedAt: invitePostedAt,
        },
      },
    },
    select: { channels: { select: { id: true } } },
  });

  yield* Option.match(connection, {
    onNone: () => Effect.void,
    onSome: (status) =>
      db.teamConnection.create({
        data: {
          id: connectionId,
          status,
          peers: {
            create: {
              kind: "reintersect",
              role: "host",
              status: "active",
              teamId,
              organizationId: REINTERSECT_ORG_ID,
              displayName: "Reintersect",
            },
          },
        },
      }),
  });

  const channel = yield* Array.head(group.channels);

  return { channelId: channel.id, connectionId };
});

const invitePosts = (channelId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatImportChannel.findUniqueOrThrow({
      where: { id: channelId },
      select: { connectInvitePostedAt: true },
    }),
  );

const partnerInvite = (token: string) =>
  m.connect_import_partner_invite_message({
    workspace: "Reintersect",
    link: connectJoinUrl({ shareUrl, token }),
  });

describe("announceSlackImport partner invites", () => {
  it.effect("posts the Connect invite once into each partner channel awaiting its partner", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId } = yield* seedImport;
      const pending = Option.some("pending" as const);
      const partner = yield* seedPartnerChannel({
        importId,
        sourceChannelId: "C_PARTNER",
        connection: pending,
      });
      const outside = yield* seedPartnerChannel({
        importId,
        sourceChannelId: "C_PARTNER_OUTSIDE",
        connection: pending,
      });
      const joined = yield* seedPartnerChannel({
        importId,
        sourceChannelId: "C_PARTNER_JOINED",
        connection: Option.some("active"),
      });
      const unconnected = yield* seedPartnerChannel({
        importId,
        sourceChannelId: "C_PARTNER_NONE",
        connection: Option.none(),
      });
      const alreadyPosted = yield* seedPartnerChannel({
        importId,
        sourceChannelId: "C_PARTNER_POSTED",
        connection: pending,
        invitePostedAt: new Date(0),
      });
      const now = yield* Clock.currentTimeMillis;

      yield* db.connectInvite.create({
        data: {
          id: "open-invite-token",
          connectionId: partner.connectionId,
          expiresAt: new Date(now + 14 * DAY_MS),
        },
      });

      const { results } = yield* announceSlackImport({
        importId,
        channelIds: [],
        partnerChannelIds: [
          partner.channelId,
          outside.channelId,
          joined.channelId,
          unconnected.channelId,
          alreadyPosted.channelId,
          partner.channelId,
          "unknown",
        ],
        text: "Hello",
      });

      expect(results).toStrictEqual([
        { channelId: partner.channelId, outcome: "posted" },
        { channelId: outside.channelId, outcome: "not_in_channel" },
        { channelId: "unknown", outcome: "failed" },
      ]);
      expect(slack.posts).toStrictEqual([
        {
          channelId: "C_PARTNER",
          text: partnerInvite("open-invite-token"),
          token: USER_TOKEN,
        },
      ]);
      expect((yield* invitePosts(partner.channelId)).connectInvitePostedAt).not.toBeNull();
      expect(
        yield* Effect.forEach([outside, joined, unconnected], ({ channelId }) =>
          invitePosts(channelId),
        ),
      ).toStrictEqual([
        { connectInvitePostedAt: null },
        { connectInvitePostedAt: null },
        { connectInvitePostedAt: null },
      ]);
      expect(yield* db.connectInvite.count({ where: { connectionId: partner.connectionId } })).toBe(
        1,
      );
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "extras",
        announcedAt: expect.any(Date),
      });

      const events = yield* posthog.getCapturedEvents;

      expect(Array.map(events, ({ event }) => event)).toStrictEqual([
        "import_partner_invites_posted",
      ]);
      expect(events[0]?.properties).toMatchObject({
        import_id: importId,
        provider: "slack",
        posted: 1,
        failed: 2,
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("mints a fresh invite when the open one expires within a week", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId, channelIds } = yield* seedImport;
      const partner = yield* seedPartnerChannel({
        importId,
        sourceChannelId: "C_PARTNER",
        connection: Option.some("pending"),
      });
      const now = yield* Clock.currentTimeMillis;

      yield* db.connectInvite.create({
        data: {
          id: "expiring-invite-token",
          connectionId: partner.connectionId,
          expiresAt: new Date(now + DAY_MS),
        },
      });

      const { results } = yield* announceSlackImport({
        importId,
        channelIds: channelIds.slice(0, 1),
        partnerChannelIds: [partner.channelId],
        text: "Hello",
      });

      const invites = yield* db.connectInvite.findMany({
        where: { connectionId: partner.connectionId },
        orderBy: { expiresAt: "desc" },
        select: { id: true, createdByMemberId: true },
      });
      const [minted] = invites;

      expect(results).toStrictEqual([
        { channelId: channelIds[0], outcome: "posted" },
        { channelId: partner.channelId, outcome: "posted" },
      ]);
      expect(invites).toHaveLength(2);
      expect(minted?.createdByMemberId).toBe(AUSTIN_MEMBER_ID);
      expect(
        Array.map(slack.posts, ({ channelId, token }) => ({ channelId, token })),
      ).toStrictEqual([
        { channelId: "C_GENERAL", token: BOT_TOKEN },
        { channelId: "C_PARTNER", token: USER_TOKEN },
      ]);
      expect(slack.posts[1]?.text).toBe(partnerInvite(minted?.id ?? ""));

      const events = yield* posthog.getCapturedEvents;

      expect(Array.map(events, ({ event, properties }) => ({ event, properties }))).toMatchObject([
        {
          event: "import_announced",
          properties: { provider: "slack", channels: 1, failed_channels: 0 },
        },
        {
          event: "import_partner_invites_posted",
          properties: { provider: "slack", posted: 1, failed: 0 },
        },
      ]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("posts partner invites as the admin when the import holds no bot token", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { importId } = yield* seedImportHolding(null);
      const partner = yield* seedPartnerChannel({
        importId,
        sourceChannelId: "C_PARTNER",
        connection: Option.some("pending"),
      });

      const { results } = yield* announceSlackImport({
        importId,
        channelIds: [],
        partnerChannelIds: [partner.channelId],
        text: "Hello",
      });

      expect(results).toStrictEqual([{ channelId: partner.channelId, outcome: "posted" }]);
      expect(
        Array.map(slack.posts, ({ channelId, token }) => ({ channelId, token })),
      ).toStrictEqual([{ channelId: "C_PARTNER", token: USER_TOKEN }]);
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "extras",
      });
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });

  it.effect("stays on the step and frees the channel when every partner invite is refused", () => {
    const slack = makeSlack();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { importId } = yield* seedImport;
      const outside = yield* seedPartnerChannel({
        importId,
        sourceChannelId: "C_PARTNER_OUTSIDE",
        connection: Option.some("pending"),
      });

      const { results } = yield* announceSlackImport({
        importId,
        channelIds: [],
        partnerChannelIds: [outside.channelId],
        text: "Hello",
      });

      expect(results).toStrictEqual([{ channelId: outside.channelId, outcome: "not_in_channel" }]);
      expect(yield* invitePosts(outside.channelId)).toStrictEqual({ connectInvitePostedAt: null });
      expect(yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } })).toMatchObject({
        wizardStep: "announce",
        announcedAt: null,
      });
      expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
    }).pipe(Effect.provideService(CurrentPaid, paid), Effect.provide(testLayer(slack.layer)));
  });
});
