import type { SlackBotUser, SlackUser, SlackUserGroup } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  SlackApiError,
  SlackPlatformCause,
  SlackRateLimitedError,
  SlackRequestCause,
} from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, DiscordConnect, Slack } from "@reintersect/effect/services";
import { makeSlackStub } from "@reintersect/effect/test";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Record,
  Redacted,
  Ref,
  Stream,
  TestClock,
  TestServices,
} from "effect";
import { syncChatRoster } from "#connect/chat/roster";
import { ChatRosterSyncOutcome } from "#connect/chat/rosterTypes";
import { SLACK_ROSTER_LIST_USERS_THRESHOLD } from "#connect/slack/roster";
import {
  CONNECTION_ID,
  HOST_PEER_ID,
  loadPeer,
  SLACK_PEER_ID,
  seedConnection,
} from "#connect/testFixtures";

const NOW = Date.parse("2026-10-04T12:00:00.000Z");
const INSTALLATION_ID = "roster-installation";
const CHANNEL_ID = "C123";
const DISCORD_PEER_ID = "connect-test-discord";

interface SlackWorld {
  readonly channel: ReadonlyArray<string>;
  readonly names: Readonly<Record<string, string>>;
  readonly listed: ReadonlyArray<string>;
  readonly membersFailure: Option.Option<SlackApiError>;
  readonly rateLimits: number;
  readonly userGroups: ReadonlyArray<SlackUserGroup>;
  readonly userGroupsFailure: Option.Option<SlackApiError>;
}

class World extends Context.Tag("test/roster/World")<World, Ref.Ref<SlackWorld>>() {}

class SlackCalls extends Context.Tag("test/roster/SlackCalls")<
  SlackCalls,
  Ref.Ref<ReadonlyArray<string>>
>() {}

type SlackService = Parameters<typeof Slack.make>[0];

const isBotId = (id: string) => id.startsWith("B");

const botUser = (id: string, name: string): SlackBotUser => ({
  id,
  teamId: "T123",
  name: name.toLowerCase(),
  realName: name,
  displayName: "",
  avatarUrl: Option.some(`https://avatars.test/${id}.png`),
  email: Option.none(),
  isBot: isBotId(id),
  isDeleted: false,
  isStranger: false,
  isAdmin: false,
  isOwner: false,
  isPrimaryOwner: false,
});

const listedUser = (id: string, name: string): SlackUser => ({
  id,
  name: name.toLowerCase(),
  realName: name,
  displayName: name,
  title: "",
  email: Option.none(),
  avatarUrl: Option.none(),
  isBot: isBotId(id),
  isDeleted: false,
  isAdmin: false,
  isRestricted: false,
  isUltraRestricted: false,
  tz: Option.none(),
});

const userNotFound = new SlackApiError({
  operation: "usersInfo",
  cause: new SlackPlatformCause({ code: "user_not_found" }),
});

const SlackStubLayer = Layer.effect(
  Slack,
  Effect.gen(function* () {
    const world = yield* World;
    const calls = yield* SlackCalls;

    const record = (call: string) => Ref.update(calls, Array.append(call));

    const listConversationMembers: SlackService["listConversationMembers"] = ({ channelId }) =>
      record(`members:${channelId}`).pipe(
        Effect.zipRight(Ref.get(world)),
        Effect.flatMap(({ channel, membersFailure }) =>
          Option.match(membersFailure, {
            onNone: () => Effect.succeed(channel),
            onSome: Effect.fail,
          }),
        ),
      );
    const listUsers: SlackService["listUsers"] = () =>
      Stream.unwrap(
        record("users.list").pipe(
          Effect.zipRight(Ref.get(world)),
          Effect.map(({ listed, names }) =>
            Stream.fromIterable(Array.map(listed, (id) => listedUser(id, names[id] ?? id))),
          ),
        ),
      );
    const userInfo: SlackService["userInfo"] = ({ userId }) =>
      record(`users.info:${userId}`).pipe(
        Effect.zipRight(
          Ref.getAndUpdate(world, (current) => ({
            ...current,
            rateLimits: Math.max(0, current.rateLimits - 1),
          })),
        ),
        Effect.flatMap(({ names, rateLimits }) =>
          Effect.if(rateLimits > 0, {
            onTrue: () =>
              Effect.fail(
                new SlackRateLimitedError({ operation: "usersInfo", retryAfterMs: 2000 }),
              ),
            onFalse: () =>
              Option.match(Record.get(names, userId), {
                onNone: () => Effect.fail(userNotFound),
                onSome: (name) => Effect.succeed(botUser(userId, name)),
              }),
          }),
        ),
      );

    const listUserGroups: SlackService["listUserGroups"] = () =>
      record("usergroups.list").pipe(
        Effect.zipRight(Ref.get(world)),
        Effect.flatMap(({ userGroups, userGroupsFailure }) =>
          Option.match(userGroupsFailure, {
            onNone: () => Effect.succeed([...userGroups]),
            onSome: Effect.fail,
          }),
        ),
      );

    return Slack.make({
      ...makeSlackStub(),
      listConversationMembers,
      listUsers,
      userInfo,
      listUserGroups,
    });
  }),
);

const EncryptionLayer = AgentEnvironmentEncryption.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(
        new Map([["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")]]),
      ),
    ),
  ),
);

const EMPTY_WORLD: SlackWorld = {
  channel: [],
  names: {},
  listed: [],
  membersFailure: Option.none(),
  rateLimits: 0,
  userGroups: [],
  userGroupsFailure: Option.none(),
};

const testLayer = Layer.mergeAll(SlackStubLayer, EncryptionLayer, DiscordConnect.Default).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      Layer.effect(World, Ref.make(EMPTY_WORLD)),
      Layer.effect(SlackCalls, Ref.make<ReadonlyArray<string>>([])),
    ),
  ),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setup = Effect.gen(function* () {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;

  yield* TestClock.setTime(NOW);
  yield* seedConnection;
  yield* db.connectChatInstallation.create({
    data: {
      provider: "slack",
      id: INSTALLATION_ID,
      organizationId: REINTERSECT_ORG_ID,
      externalWorkspaceId: "T123",
      externalWorkspaceName: "Acme",
      appId: "A123",
      botId: "B123",
      botUserId: "BOT",
      installedByExternalUserId: "U999",
      status: "active",
    },
  });

  const tokenEnvelope = yield* encryption.encryptSlackConnectBotToken({
    installationId: INSTALLATION_ID,
    token: Redacted.make("xoxb-test"),
  });

  yield* db.connectChatInstallationSecret.create({
    data: { installationId: INSTALLATION_ID, tokenEnvelope },
  });
  yield* db.teamConnectionPeer.update({
    where: { id: SLACK_PEER_ID },
    data: { chatInstallationId: INSTALLATION_ID, chatChannelId: CHANNEL_ID },
  });
});

const inSlack = (world: Partial<SlackWorld>) =>
  Effect.gen(function* () {
    const current = yield* World;
    const calls = yield* SlackCalls;

    yield* Ref.update(current, (previous) => ({ ...previous, ...world }));
    yield* Ref.set(calls, []);
  });

const slackCalls = Effect.flatMap(SlackCalls, Ref.get);

const sync = (externalUserIds?: ReadonlyArray<string>) =>
  syncChatRoster({ peerId: SLACK_PEER_ID, externalUserIds: Option.fromNullable(externalUserIds) });

const roster = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.connectChannelMember.findMany({
    where: { peerId: SLACK_PEER_ID },
    orderBy: { externalUserId: "asc" },
    select: { externalUserId: true, displayName: true, state: true, isBot: true },
  });

  return Array.map(
    rows,
    ({ externalUserId, displayName, state, isBot }) =>
      `${externalUserId}:${displayName}:${state}${isBot ? ":bot" : ""}`,
  );
});

const skipped = (reason: Parameters<typeof ChatRosterSyncOutcome.Skipped>[0]["reason"]) =>
  ChatRosterSyncOutcome.Skipped({ reason });

describe("syncChatRoster for a Slack channel", () => {
  it.effect("writes the channel's people and apps from users.info, without the Connect bot", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* inSlack({
        channel: ["U1", "U2", "BOT", "B0PAGER"],
        names: { U1: "Ada", U2: "Grace", BOT: "Reintersect", B0PAGER: "Pager" },
      });

      const outcome = yield* sync();

      expect(outcome).toStrictEqual(
        ChatRosterSyncOutcome.Synced({ present: 3, joined: 3, left: 0 }),
      );
      expect(yield* roster).toStrictEqual([
        "B0PAGER:Pager:present:bot",
        "U1:Ada:present",
        "U2:Grace:present",
      ]);
      expect(yield* slackCalls).toStrictEqual([
        `members:${CHANNEL_ID}`,
        "users.info:U1",
        "users.info:U2",
        "users.info:B0PAGER",
        "usergroups.list",
      ]);
      expect(yield* loadPeer(SLACK_PEER_ID)).toMatchObject({
        rosterCount: 2,
        rosterSyncedAt: new Date(NOW),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reuses the profiles it has, looks up only newcomers and marks leavers", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* inSlack({ channel: ["U1", "U2"], names: { U1: "Ada", U2: "Grace", U3: "Linus" } });
      yield* sync();
      yield* TestClock.adjust("1 hour");
      yield* inSlack({ channel: ["U1", "U3"] });

      const outcome = yield* sync();

      expect(outcome).toStrictEqual(
        ChatRosterSyncOutcome.Synced({ present: 2, joined: 1, left: 1 }),
      );
      expect(yield* roster).toStrictEqual(["U1:Ada:present", "U2:Grace:left", "U3:Linus:present"]);
      expect(yield* slackCalls).toStrictEqual([
        `members:${CHANNEL_ID}`,
        "users.info:U3",
        "usergroups.list",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a person Slack cannot describe under their id and asks again next time", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* inSlack({ channel: ["U1", "U9"], names: { U1: "Ada" } });
      yield* sync();

      expect(yield* roster).toStrictEqual(["U1:Ada:present", "U9:U9:present"]);

      yield* TestClock.adjust("1 day");
      yield* inSlack({ names: { U1: "Ada", U9: "Margaret" } });
      yield* sync();

      expect(yield* roster).toStrictEqual(["U1:Ada:present", "U9:Margaret:present"]);
      expect(yield* slackCalls).toStrictEqual([
        `members:${CHANNEL_ID}`,
        "users.info:U9",
        "usergroups.list",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("pages users.list for a big channel and looks up only people it does not list", () =>
    Effect.gen(function* () {
      const colleagues = Array.makeBy(
        SLACK_ROSTER_LIST_USERS_THRESHOLD + 1,
        (index) => `U${index}`,
      );

      yield* setup;
      yield* inSlack({
        channel: [...colleagues, "UGUEST"],
        listed: [...colleagues, "UELSEWHERE"],
        names: { UGUEST: "Guest" },
      });

      const outcome = yield* sync();

      expect(outcome).toStrictEqual(
        ChatRosterSyncOutcome.Synced({
          present: colleagues.length + 1,
          joined: colleagues.length + 1,
          left: 0,
        }),
      );
      expect(yield* slackCalls).toStrictEqual([
        `members:${CHANNEL_ID}`,
        "users.list",
        "users.info:UGUEST",
        "usergroups.list",
      ]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(colleagues.length + 1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never looks up a forgotten person, but still moves them in and out", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* inSlack({ channel: ["U1", "U2"], names: { U1: "Ada", U2: "Grace" } });
      yield* sync();
      yield* db.connectChannelMember.update({
        where: { peerId_externalUserId: { peerId: SLACK_PEER_ID, externalUserId: "U2" } },
        data: { forgottenAt: new Date(NOW), displayName: "U2" },
      });
      yield* TestClock.adjust("1 day");
      yield* inSlack({});
      yield* sync();

      expect(yield* roster).toStrictEqual(["U1:Ada:present", "U2:U2:present"]);
      expect(yield* slackCalls).toStrictEqual([`members:${CHANNEL_ID}`, "usergroups.list"]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(1);

      yield* TestClock.adjust("1 day");
      yield* inSlack({ channel: ["U1"] });
      yield* sync();

      expect(yield* roster).toStrictEqual(["U1:Ada:present", "U2:U2:left"]);

      yield* TestClock.adjust("1 minute");
      yield* inSlack({ channel: ["U1", "U2"] });
      yield* sync(["U2"]);

      expect(yield* roster).toStrictEqual(["U1:Ada:present", "U2:U2:present"]);
      expect(yield* slackCalls).toStrictEqual([`members:${CHANNEL_ID}`]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("refreshes only the named people: adds those in the channel, removes the rest", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* inSlack({ channel: ["U1", "U2"], names: { U1: "Ada", U2: "Grace", U3: "Linus" } });
      yield* sync();
      yield* TestClock.adjust("1 minute");
      yield* inSlack({ channel: ["U1", "U3"] });

      const outcome = yield* sync(["U3", "U2", "U3"]);

      expect(outcome).toStrictEqual(ChatRosterSyncOutcome.Refreshed({ present: 1, absent: 1 }));
      expect(yield* roster).toStrictEqual(["U1:Ada:present", "U2:Grace:left", "U3:Linus:present"]);
      expect(yield* slackCalls).toStrictEqual([`members:${CHANNEL_ID}`, "users.info:U3"]);
      expect(yield* loadPeer(SLACK_PEER_ID)).toMatchObject({
        rosterCount: 2,
        rosterSyncedAt: new Date(NOW),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the Connect bot off the roster when a join event names it", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* inSlack({ channel: ["U1", "BOT"], names: { U1: "Ada", BOT: "Reintersect" } });

      const outcome = yield* sync(["BOT", "U1"]);

      expect(outcome).toStrictEqual(ChatRosterSyncOutcome.Refreshed({ present: 1, absent: 1 }));
      expect(yield* roster).toStrictEqual(["U1:Ada:present"]);
      expect(yield* slackCalls).toStrictEqual([`members:${CHANNEL_ID}`, "users.info:U1"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("marks everyone left once only the Connect bot is still in the channel", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* inSlack({ channel: ["U1", "U2", "BOT"], names: { U1: "Ada", U2: "Grace" } });
      yield* sync();
      yield* TestClock.adjust("1 hour");
      yield* inSlack({ channel: ["BOT"] });

      const outcome = yield* sync();

      expect(outcome).toStrictEqual(
        ChatRosterSyncOutcome.Synced({ present: 0, joined: 0, left: 2 }),
      );
      expect(yield* roster).toStrictEqual(["U1:Ada:left", "U2:Grace:left"]);
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterCount).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("syncs the workspace's user groups with a full sync and drops deleted ones", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const userGroups = Effect.map(
        db.connectChatUserGroup.findMany({
          where: { peerId: SLACK_PEER_ID },
          orderBy: { handle: "asc" },
          select: { externalGroupId: true, handle: true, displayName: true },
        }),
        Array.map(({ externalGroupId, handle, displayName }) =>
          [externalGroupId, handle, displayName].join(":"),
        ),
      );

      yield* setup;
      yield* inSlack({
        channel: ["U1"],
        names: { U1: "Ada" },
        userGroups: [
          { id: "S0ONCALL", handle: "acme-oncall", name: "Acme on-call" },
          { id: "S0DESIGN", handle: "design", name: "Design" },
        ],
      });
      yield* sync();

      expect(yield* userGroups).toStrictEqual([
        "S0ONCALL:acme-oncall:Acme on-call",
        "S0DESIGN:design:Design",
      ]);

      const actor = yield* db.actor.create({
        data: {
          kind: "external",
          sourcePeerId: SLACK_PEER_ID,
          externalUserId: "S0ONCALL",
          displayName: "acme-oncall",
        },
        select: { id: true },
      });

      yield* TestClock.adjust("1 day");
      yield* inSlack({ userGroups: [{ id: "S0ONCALL", handle: "oncall", name: "On-call" }] });
      yield* sync();
      yield* sync(["U1"]);

      expect(yield* userGroups).toStrictEqual(["S0ONCALL:oncall:On-call"]);
      expect(
        yield* db.actor.findUniqueOrThrow({
          where: { id: actor.id },
          select: { displayName: true },
        }),
      ).toStrictEqual({ displayName: "oncall" });
      expect(yield* slackCalls).toStrictEqual([
        `members:${CHANNEL_ID}`,
        "usergroups.list",
        `members:${CHANNEL_ID}`,
        "users.info:U1",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect.each(["missing_scope", "paid_teams_only", "ratelimited"])(
    "keeps the roster sync when Slack answers the user group list with %s",
    (code) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* setup;
        yield* inSlack({
          channel: ["U1"],
          names: { U1: "Ada" },
          userGroupsFailure: Option.some(
            new SlackApiError({
              operation: "usergroupsList",
              cause: new SlackPlatformCause({ code }),
            }),
          ),
        });

        expect(yield* sync()).toStrictEqual(
          ChatRosterSyncOutcome.Synced({ present: 1, joined: 1, left: 0 }),
        );
        expect(yield* roster).toStrictEqual(["U1:Ada:present"]);
        expect(yield* db.connectChatUserGroup.count({ where: { peerId: SLACK_PEER_ID } })).toBe(0);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits out a users.info rate limit instead of failing the sync", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* inSlack({ channel: ["U1"], names: { U1: "Ada" }, rateLimits: 2 });

      const running = yield* Effect.fork(sync());

      yield* TestClock.adjust("3 seconds").pipe(
        Effect.zipRight(TestServices.provideLive(Effect.sleep("20 millis"))),
        Effect.zipRight(Fiber.poll(running)),
        Effect.repeat({ until: (polled) => Option.isSome(polled), times: 250 }),
      );

      expect(yield* Fiber.join(running)).toStrictEqual(
        ChatRosterSyncOutcome.Synced({ present: 1, joined: 1, left: 0 }),
      );
      expect(yield* slackCalls).toStrictEqual([
        `members:${CHANNEL_ID}`,
        "users.info:U1",
        "users.info:U1",
        "users.info:U1",
        "usergroups.list",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails on a transient Slack error so the queue retries the sync", () => {
    const failure = new SlackApiError({
      operation: "conversationsMembers",
      cause: new SlackRequestCause({ message: "socket hang up" }),
    });

    return Effect.gen(function* () {
      yield* setup;
      yield* inSlack({ membersFailure: Option.some(failure) });

      expect(yield* Effect.exit(sync())).toStrictEqual(Exit.fail(failure));
      expect((yield* loadPeer(SLACK_PEER_ID)).rosterSyncedAt).toBeNull();
    }).pipe(Effect.provide(testLayer));
  });
});

describe("syncChatRoster skips", () => {
  it.effect("a channel Slack no longer lets the bot read", () =>
    Effect.gen(function* () {
      yield* setup;
      yield* inSlack({
        membersFailure: Option.some(
          new SlackApiError({
            operation: "conversationsMembers",
            cause: new SlackPlatformCause({ code: "channel_not_found" }),
          }),
        ),
      });

      expect(yield* sync()).toStrictEqual(skipped("slack_unavailable"));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("an installation whose bot token is gone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.connectChatInstallationSecret.delete({
        where: { installationId: INSTALLATION_ID },
      });

      expect(yield* sync()).toStrictEqual(skipped("slack_token_unavailable"));
      expect(yield* slackCalls).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("a frozen roster, an ended peer and a channel Slack reports as empty", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;

      expect(yield* sync()).toStrictEqual(skipped("empty_roster"));

      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { status: "disconnected" },
      });

      expect(yield* sync()).toStrictEqual(skipped("peer_ended"));

      yield* db.teamConnectionPeer.update({
        where: { id: SLACK_PEER_ID },
        data: { status: "active", rosterFrozenAt: new Date(NOW) },
      });

      expect(yield* sync()).toStrictEqual(skipped("roster_frozen"));
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("a Discord peer with no installation, a Reintersect peer and a missing peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* setup;
      yield* db.teamConnectionPeer.create({
        data: {
          id: DISCORD_PEER_ID,
          connectionId: CONNECTION_ID,
          kind: "discord",
          role: "peer",
          status: "paused",
          chatChannelId: "1234567890123456789",
          displayName: "Acme server",
        },
      });

      const outcomes = yield* Effect.forEach(
        [DISCORD_PEER_ID, HOST_PEER_ID, "missing-peer"],
        (peerId) => syncChatRoster({ peerId, externalUserIds: Option.none() }),
      );

      expect(outcomes).toStrictEqual([
        skipped("channel_missing"),
        skipped("not_chat_peer"),
        skipped("peer_missing"),
      ]);
      expect(yield* slackCalls).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
