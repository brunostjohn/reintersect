import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import {
  ConnectAlreadyConnectedError,
  ConnectInviteInvalidError,
  ConnectSlackChannelUnavailableError,
  SlackApiError,
  SlackOAuthHandoffInvalidError,
  SlackPlatformCause,
  SlackRateLimitedError,
} from "@reintersect/effect/errors";
import { revokeChatInstallation } from "@reintersect/effect/services/connect";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Effect, Exit, Layer } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { finalizeChatPeerDisconnect } from "#connect/chat/lifecycle";
import { createInvite } from "./invite";
import { readOnlyUrl } from "./link";
import { chooseChannel, listInstallChannels } from "./slackChannels";
import { slackConnectedNotice, slackDisconnectedNotice } from "./slackCopy";
import { beginSlackInstall } from "./slackOAuth";
import {
  connectSlackChannel,
  installSlackFromInvite,
  makeSlackFake,
  SLACK_BOT_TOKEN,
  SLACK_NOTICE_TS,
  SLACK_TEAM_ICON_URL,
  SlackConnectTestLayer,
  seedPendingDelivery,
  seedSandboxSlackInvite,
  seedSlackInvite,
  slackPostTs,
} from "./slackTestFixtures";

const ServerLayer = createServerTestLayer({ seed: true });

const withSlack = (slack: ReturnType<typeof makeSlackFake>) =>
  Layer.mergeAll(ServerLayer, SlackConnectTestLayer, slack.layer);

const reinstallSlack = (connectionId: string) =>
  Effect.gen(function* () {
    const { token } = yield* createInvite({ connectionId, memberId: BRUNO_MEMBER_ID });

    const { nonce } = yield* installSlackFromInvite(token);

    return { token, nonce };
  });

interface UninstallAndReinstallOptions {
  readonly connectionId: string;
  readonly installationId: string;
}

const uninstallAndReinstall = ({ connectionId, installationId }: UninstallAndReinstallOptions) =>
  revokeChatInstallation({ installationId, reason: "app_uninstalled" }).pipe(
    Effect.andThen(reinstallSlack(connectionId)),
  );

describe("listInstallChannels", () => {
  it.effect("lists public channels and joined private channels by name", () =>
    Effect.gen(function* () {
      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installSlackFromInvite(token);

      expect(yield* listInstallChannels({ nonce })).toStrictEqual({
        installation: { slackTeamName: "Acme", slackTeamIconUrl: SLACK_TEAM_ICON_URL },
        channels: [
          { id: "C0GENERAL", name: "general", isPrivate: false, isMember: true, memberCount: 12 },
          {
            id: "C0RANDOM",
            name: "random",
            isPrivate: false,
            isMember: false,
            memberCount: undefined,
          },
          {
            id: "G0SECRET",
            name: "secret",
            isPrivate: true,
            isMember: true,
            memberCount: undefined,
          },
        ],
      });
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("hides channels live Slack peers hold and lists a disconnected peer's channel", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* connectSlackChannel("C0GENERAL", seedSlackInvite);

      const disconnected = yield* connectSlackChannel("C0RANDOM", seedSlackInvite);

      yield* db.teamConnectionPeer.update({
        where: { id: disconnected.peer.id },
        data: { status: "disconnected" },
      });

      const { connectionId, token } = yield* seedSlackInvite;
      const { nonce } = yield* installSlackFromInvite(token);

      const { channels } = yield* listInstallChannels({ nonce });
      const taken = yield* Effect.exit(chooseChannel({ nonce, channelId: "C0GENERAL" }));

      expect(channels.map(({ id }) => id)).toStrictEqual(["C0RANDOM", "G0SECRET"]);
      expect(taken).toStrictEqual(
        Exit.fail(new ConnectSlackChannelUnavailableError({ reason: "connected_elsewhere" })),
      );
      expect(yield* db.teamConnectionPeer.count({ where: { connectionId, kind: "slack" } })).toBe(
        0,
      );
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("hides and refuses a channel another workspace's connection holds", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* connectSlackChannel("C0GENERAL", seedSlackInvite);

      const { connectionId, token } = yield* seedSandboxSlackInvite;
      const { nonce } = yield* installSlackFromInvite(token);

      const { channels } = yield* listInstallChannels({ nonce });
      const taken = yield* Effect.exit(chooseChannel({ nonce, channelId: "C0GENERAL" }));

      expect(
        yield* db.connectChatInstallation.count({
          where: { provider: "slack", externalWorkspaceId: "T0ACME" },
        }),
      ).toBe(2);
      expect(channels.map(({ id }) => id)).toStrictEqual(["C0RANDOM", "G0SECRET"]);
      expect(taken).toStrictEqual(
        Exit.fail(new ConnectSlackChannelUnavailableError({ reason: "connected_elsewhere" })),
      );
      expect(yield* db.teamConnectionPeer.count({ where: { connectionId, kind: "slack" } })).toBe(
        0,
      );
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("rejects an unknown install nonce", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(listInstallChannels({ nonce: "unknown" }));

      expect(exit).toStrictEqual(Exit.fail(new SlackOAuthHandoffInvalidError()));
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );
});

describe("chooseChannel", () => {
  it.effect("joins, activates the Slack peer, consumes the invite and pins the notice", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;
      const jobs = yield* BackgroundJobsTest;

      const { connectionId, linkNonce, token } = yield* seedSlackInvite;
      const { nonce } = yield* installSlackFromInvite(token);

      const chosen = yield* chooseChannel({ nonce, channelId: "C0RANDOM" });

      const link = readOnlyUrl({ id: connectionId, secret: { linkNonce } });
      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });
      const peer = yield* db.teamConnectionPeer.findFirstOrThrow({
        where: { connectionId, kind: "slack" },
        include: { chatInstallation: true },
      });

      expect(chosen).toStrictEqual({ readOnlyUrl: link, channelName: "random" });
      expect(peer).toMatchObject({
        role: "peer",
        status: "active",
        displayName: "Acme",
        avatarUrl: SLACK_TEAM_ICON_URL,
        chatChannelId: "C0RANDOM",
        chatChannelName: "random",
        chatChannelKind: "text",
        teamId: null,
        chatNoticeMessageId: SLACK_NOTICE_TS,
        chatInstallation: { status: "active" },
      });
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedByPeerId: peer.id,
      });
      expect(
        yield* db.teamConnection.findUniqueOrThrow({ where: { id: connectionId } }),
      ).toMatchObject({ status: "active" });
      expect(
        (yield* jobs.getScheduledJobs).filter(
          ({ jobId }) => jobId === "connect-adopt-imported-actors",
        ),
      ).toMatchObject([
        {
          payload: {
            peerId: peer.id,
            provider: "slack",
            sourceWorkspaceId: peer.chatInstallation?.externalWorkspaceId,
          },
          idempotencyKey: peer.id,
        },
      ]);
      expect(slack.calls.slice(1)).toStrictEqual([
        { method: "joinConversation", channelId: "C0RANDOM" },
        {
          method: "postBotMessage",
          channelId: "C0RANDOM",
          token: SLACK_BOT_TOKEN,
          text: slackConnectedNotice({
            circleName: "Launch partners",
            workspaceName: organization.name,
            readOnlyUrl: link,
          }),
        },
        { method: "pinMessage", channelId: "C0RANDOM", ts: SLACK_NOTICE_TS },
      ]);

      const captures = yield* posthog.getCapturedEvents;

      expect(captures.filter(({ event }) => event === "connect_chat_installed")).toMatchObject([
        {
          properties: {
            target_connection_id: connectionId,
            provider: "slack",
            channel_kind: "text",
            private_channel: false,
            resumed: false,
          },
        },
      ]);
      expect(
        captures.filter(({ event }) => event === "circle_connection_peer_joined"),
      ).toMatchObject([
        {
          properties: { target_connection_id: connectionId, peer_kind: "slack", via: "invite" },
        },
      ]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("does not join a private channel the bot is already in", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installSlackFromInvite(token);

      yield* chooseChannel({ nonce, channelId: "G0SECRET" });

      expect(slack.calls.map(({ method }) => method)).toStrictEqual([
        "connectExchangeCode",
        "postBotMessage",
        "pinMessage",
      ]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("rejects archived, unjoined private and unknown channels without side effects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, token } = yield* seedSlackInvite;
      const { nonce } = yield* installSlackFromInvite(token);

      const archived = yield* Effect.exit(chooseChannel({ nonce, channelId: "C0OLD" }));
      const hidden = yield* Effect.exit(chooseChannel({ nonce, channelId: "G0HIDDEN" }));
      const unknown = yield* Effect.exit(chooseChannel({ nonce, channelId: "C0MISSING" }));

      expect(archived).toStrictEqual(
        Exit.fail(new ConnectSlackChannelUnavailableError({ reason: "archived" })),
      );
      expect(hidden).toStrictEqual(
        Exit.fail(new ConnectSlackChannelUnavailableError({ reason: "private_not_joined" })),
      );
      expect(unknown).toStrictEqual(
        Exit.fail(new ConnectSlackChannelUnavailableError({ reason: "not_found" })),
      );
      expect(yield* db.teamConnectionPeer.count({ where: { connectionId } })).toBe(1);
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedAt: null,
      });
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("fails a second choose once the invite is consumed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, token } = yield* seedSlackInvite;
      const first = yield* installSlackFromInvite(token);
      const second = yield* installSlackFromInvite(token);

      yield* chooseChannel({ nonce: first.nonce, channelId: "C0GENERAL" });

      const replayed = yield* Effect.exit(
        chooseChannel({ nonce: first.nonce, channelId: "C0GENERAL" }),
      );
      const consumed = yield* Effect.exit(
        chooseChannel({ nonce: second.nonce, channelId: "C0RANDOM" }),
      );
      const restarted = yield* Effect.exit(beginSlackInstall({ token }));

      expect(replayed).toStrictEqual(Exit.fail(new SlackOAuthHandoffInvalidError()));
      expect(consumed).toStrictEqual(
        Exit.fail(new ConnectInviteInvalidError({ reason: "consumed" })),
      );
      expect(restarted).toStrictEqual(
        Exit.fail(new ConnectInviteInvalidError({ reason: "consumed" })),
      );
      expect(yield* db.teamConnectionPeer.count({ where: { connectionId, kind: "slack" } })).toBe(
        1,
      );
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("keeps one active Slack peer per connection until it is disconnected", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, token } = yield* seedSlackInvite;
      const first = yield* installSlackFromInvite(token);
      const { nonce: rival } = yield* reinstallSlack(connectionId);

      yield* chooseChannel({ nonce: first.nonce, channelId: "C0GENERAL" });

      const fresh = yield* createInvite({ connectionId, memberId: BRUNO_MEMBER_ID });
      const begun = yield* Effect.exit(beginSlackInstall({ token: fresh.token }));
      const raced = yield* Effect.exit(chooseChannel({ nonce: rival, channelId: "G0SECRET" }));

      expect(begun).toStrictEqual(Exit.fail(new ConnectAlreadyConnectedError()));
      expect(raced).toStrictEqual(Exit.fail(new ConnectAlreadyConnectedError()));

      yield* db.teamConnectionPeer.updateMany({
        where: { connectionId, kind: "slack" },
        data: { status: "disconnected" },
      });

      const { nonce } = yield* installSlackFromInvite(fresh.token);

      yield* chooseChannel({ nonce, channelId: "C0RANDOM" });

      expect(
        yield* db.teamConnectionPeer.findMany({
          where: { connectionId, kind: "slack" },
          select: { status: true, chatChannelId: true },
          orderBy: { chatChannelId: "asc" },
        }),
      ).toStrictEqual([
        { status: "disconnected", chatChannelId: "C0GENERAL" },
        { status: "active", chatChannelId: "C0RANDOM" },
      ]);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("reconnects the channel of a disconnected Slack peer", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const connected = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);

      yield* db.teamConnectionPeer.update({
        where: { id: connected.peer.id },
        data: { status: "disconnected" },
      });

      const { nonce } = yield* reinstallSlack(connected.connectionId);

      yield* chooseChannel({ nonce, channelId: "C0GENERAL" });

      const peers = yield* db.teamConnectionPeer.findMany({
        where: { connectionId: connected.connectionId, kind: "slack", chatChannelId: "C0GENERAL" },
        select: { id: true, status: true },
      });

      expect(peers).toHaveLength(2);
      expect(peers).toContainEqual({ id: connected.peer.id, status: "disconnected" });
      expect(peers.filter(({ status }) => status === "active")).toHaveLength(1);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("unpins the disconnect notice once the channel is connected again", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const connected = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);

      yield* db.teamConnectionPeer.update({
        where: { id: connected.peer.id },
        data: { status: "disconnected" },
      });
      yield* finalizeChatPeerDisconnect({
        peer: { id: connected.peer.id, kind: "slack" },
        by: "host",
      });

      const { nonce } = yield* reinstallSlack(connected.connectionId);

      yield* chooseChannel({ nonce, channelId: "C0GENERAL" });

      const peers = yield* db.teamConnectionPeer.findMany({
        where: { connectionId: connected.connectionId, kind: "slack" },
        select: { status: true, chatNoticeMessageId: true },
        orderBy: { status: "asc" },
      });

      expect(
        slack.calls.filter(({ method }) => method === "pinMessage" || method === "unpinMessage"),
      ).toStrictEqual([
        { method: "pinMessage", channelId: "C0GENERAL", ts: SLACK_NOTICE_TS },
        { method: "pinMessage", channelId: "C0GENERAL", ts: slackPostTs(1) },
        { method: "unpinMessage", channelId: "C0GENERAL", ts: SLACK_NOTICE_TS },
        { method: "pinMessage", channelId: "C0GENERAL", ts: slackPostTs(2) },
        { method: "unpinMessage", channelId: "C0GENERAL", ts: slackPostTs(1) },
      ]);
      expect(peers).toStrictEqual([
        { status: "active", chatNoticeMessageId: slackPostTs(2) },
        { status: "disconnected", chatNoticeMessageId: slackPostTs(1) },
      ]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("keeps the new channel notice when Slack refuses to unpin an earlier one", () => {
    const slack = makeSlackFake({
      unpinMessage: () =>
        Effect.fail(new SlackRateLimitedError({ operation: "pinsRemove", retryAfterMs: 1000 })),
    });

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const connected = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
      const { nonce } = yield* uninstallAndReinstall(connected);

      yield* chooseChannel({ nonce, channelId: "C0GENERAL" });

      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: connected.peer.id } }),
      ).toMatchObject({ status: "active", chatNoticeMessageId: slackPostTs(1) });
      expect(slack.calls.filter(({ method }) => method === "pinMessage")).toStrictEqual([
        { method: "pinMessage", channelId: "C0GENERAL", ts: SLACK_NOTICE_TS },
        { method: "pinMessage", channelId: "C0GENERAL", ts: slackPostTs(1) },
      ]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("resumes a Slack peer paused by an uninstall when its channel is chosen again", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const connected = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
      const delivery = yield* seedPendingDelivery({
        connectionId: connected.connectionId,
        sourcePeerId: connected.hostPeerId,
        targetPeerId: connected.peer.id,
      });
      const { token, nonce } = yield* uninstallAndReinstall(connected);

      const { channels } = yield* listInstallChannels({ nonce });
      const chosen = yield* chooseChannel({ nonce, channelId: "C0GENERAL" });

      expect(channels.map(({ id }) => id)).toContain("C0GENERAL");
      expect(chosen.channelName).toBe("general");
      expect(
        yield* db.teamConnectionPeer.findMany({
          where: { connectionId: connected.connectionId, kind: "slack" },
          include: { chatInstallation: true },
        }),
      ).toMatchObject([
        {
          id: connected.peer.id,
          status: "active",
          statusReason: null,
          pausedUntil: null,
          chatChannelId: "C0GENERAL",
          chatInstallation: { status: "active", revokedAt: null },
        },
      ]);
      expect(
        yield* db.connectDelivery.findUniqueOrThrow({ where: { id: delivery.id } }),
      ).toMatchObject({ state: "pending", finishedAt: null });
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedByPeerId: connected.peer.id,
      });
      expect(
        slack.calls.filter(({ method }) => method === "pinMessage" || method === "unpinMessage"),
      ).toStrictEqual([
        { method: "pinMessage", channelId: "C0GENERAL", ts: SLACK_NOTICE_TS },
        { method: "pinMessage", channelId: "C0GENERAL", ts: slackPostTs(1) },
        { method: "unpinMessage", channelId: "C0GENERAL", ts: SLACK_NOTICE_TS },
      ]);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: connected.peer.id } }),
      ).toMatchObject({ chatNoticeMessageId: slackPostTs(1) });

      const captures = yield* posthog.getCapturedEvents;

      expect(captures.filter(({ event }) => event === "connect_chat_installed")).toMatchObject([
        { properties: { resumed: false } },
        { properties: { resumed: true } },
      ]);
      expect(
        captures.filter(({ event }) => event === "circle_connection_peer_joined"),
      ).toHaveLength(1);
      expect(
        captures.filter(({ event }) => event === "circle_connection_disconnected"),
      ).toStrictEqual([]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("replaces a paused Slack peer when another channel is chosen", () => {
    const slack = makeSlackFake();

    return Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const connected = yield* connectSlackChannel("C0GENERAL", seedSlackInvite);
      const delivery = yield* seedPendingDelivery({
        connectionId: connected.connectionId,
        sourcePeerId: connected.hostPeerId,
        targetPeerId: connected.peer.id,
      });
      const { token, nonce } = yield* uninstallAndReinstall(connected);

      yield* chooseChannel({ nonce, channelId: "C0RANDOM" });

      const replacement = yield* db.teamConnectionPeer.findFirstOrThrow({
        where: { connectionId: connected.connectionId, kind: "slack", status: "active" },
      });

      expect(replacement).toMatchObject({
        chatChannelId: "C0RANDOM",
        chatInstallationId: connected.installationId,
      });
      expect(replacement.id).not.toBe(connected.peer.id);
      expect(
        yield* db.teamConnectionPeer.findUniqueOrThrow({ where: { id: connected.peer.id } }),
      ).toMatchObject({
        status: "revoked",
        statusReason: "replaced",
        pausedUntil: null,
        disconnectedAt: new Date(0),
        rosterFrozenAt: new Date(0),
        chatChannelId: "C0GENERAL",
      });
      expect(
        yield* db.connectDelivery.findUniqueOrThrow({ where: { id: delivery.id } }),
      ).toMatchObject({ state: "cancelled", finishedAt: new Date(0) });
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedByPeerId: replacement.id,
      });

      const captures = yield* posthog.getCapturedEvents;

      expect(
        captures.filter(({ event }) => event === "circle_connection_disconnected"),
      ).toMatchObject([
        {
          properties: {
            target_connection_id: connected.connectionId,
            by: "peer",
            peer_kind: "slack",
            reason: "replaced",
          },
        },
      ]);
      expect(captures.filter(({ event }) => event === "connect_chat_installed")).toMatchObject([
        { properties: { resumed: false } },
        { properties: { resumed: false } },
      ]);

      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });

      expect(slack.calls.filter(({ channelId }) => channelId === "C0GENERAL")).toMatchObject([
        { method: "postBotMessage" },
        { method: "pinMessage", ts: SLACK_NOTICE_TS },
        {
          method: "postBotMessage",
          text: slackDisconnectedNotice({
            circleName: "Launch partners",
            workspaceName: organization.name,
          }),
        },
        { method: "pinMessage", ts: slackPostTs(1) },
        { method: "unpinMessage", ts: SLACK_NOTICE_TS },
      ]);
      expect(slack.calls.filter(({ channelId }) => channelId === "C0RANDOM")).toMatchObject([
        { method: "joinConversation" },
        { method: "postBotMessage" },
        { method: "pinMessage", ts: slackPostTs(2) },
      ]);
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("activates the peer when the channel notice cannot be posted", () => {
    const slack = makeSlackFake({
      postBotMessage: () =>
        Effect.fail(
          new SlackApiError({
            operation: "chatPostMessage",
            cause: new SlackPlatformCause({ code: "not_in_channel" }),
          }),
        ),
    });

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const { connectionId, token } = yield* seedSlackInvite;
      const { nonce } = yield* installSlackFromInvite(token);

      yield* chooseChannel({ nonce, channelId: "C0GENERAL" });

      expect(
        yield* db.teamConnectionPeer.findFirstOrThrow({
          where: { connectionId, kind: "slack" },
          include: { chatInstallation: true },
        }),
      ).toMatchObject({
        status: "active",
        chatNoticeMessageId: null,
        chatInstallation: { status: "active" },
      });
      expect(slack.calls.map(({ method }) => method)).not.toContain("pinMessage");
    }).pipe(Effect.provide(withSlack(slack)));
  });

  it.effect("makes a conversations-only circle a chat circle when its channel connects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { teamId, token } = yield* seedSlackInvite;

      yield* db.team.update({ where: { id: teamId }, data: { kind: "posts" } });

      const { nonce } = yield* installSlackFromInvite(token);

      yield* chooseChannel({ nonce, channelId: "C0RANDOM" });

      const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
      const captures = yield* posthog.getCapturedEvents;

      expect(team.kind).toBe("chat");
      expect(captures.filter(({ event }) => event === "circle_kind_changed")).toMatchObject([
        { properties: { from_kind: "posts", to_kind: "chat", via: "connect" } },
      ]);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );

  it.effect("leaves a chat circle's kind alone when its channel connects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { teamId, token } = yield* seedSlackInvite;
      const { nonce } = yield* installSlackFromInvite(token);

      yield* chooseChannel({ nonce, channelId: "C0RANDOM" });

      const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });
      const captures = yield* posthog.getCapturedEvents;

      expect(team.kind).toBe("chat");
      expect(captures.filter(({ event }) => event === "circle_kind_changed")).toEqual([]);
    }).pipe(Effect.provide(withSlack(makeSlackFake()))),
  );
});
