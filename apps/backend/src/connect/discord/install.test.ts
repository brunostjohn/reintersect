import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { ConnectDiscordChannelUnavailableError } from "@reintersect/effect/errors";
import { AgentEnvironmentEncryption, DiscordApi } from "@reintersect/effect/services";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Exit, Option, Redacted } from "effect";
import { createInvite } from "#connect/invite";
import { readOnlyUrl } from "#connect/link";
import { seedSlackInvite } from "#connect/slackTestFixtures";
import { chooseDiscordChannel, DISCORD_CONNECT_WEBHOOK_NAME } from "./install";
import {
  connectDiscordChannel,
  DISCORD_BOT_USER_ID,
  DiscordConnectTestLayer,
  installDiscordFromInvite,
  postedMessages,
  seedDiscordGuild,
} from "./testFixtures";

const seedConnectedLaunch = Effect.gen(function* () {
  const scenario = yield* seedDiscordGuild;
  const invite = yield* seedSlackInvite;

  const peer = yield* connectDiscordChannel({
    connectionId: invite.connectionId,
    inviteToken: invite.token,
    installerId: scenario.ada.id,
    guildId: scenario.guild.id,
    channelId: scenario.channels.launch.id,
  });

  return { ...scenario, invite, peer };
});

interface PauseAndReinstallOptions {
  readonly connectionId: string;
  readonly installerId: string;
  readonly guildId: string;
}

const pauseAndReinstall = ({ connectionId, installerId, guildId }: PauseAndReinstallOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.teamConnectionPeer.updateMany({
      where: { connectionId, kind: "discord" },
      data: { status: "paused", statusReason: "bot_removed", pausedUntil: new Date(86_400_000) },
    });

    const { token } = yield* createInvite({ connectionId, memberId: BRUNO_MEMBER_ID });

    return yield* installDiscordFromInvite({ inviteToken: token, installerId, guildId });
  });

describe("chooseDiscordChannel", () => {
  it.effect("connects a text channel through a sealed webhook and pins the notice", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;
      const encryption = yield* AgentEnvironmentEncryption;
      const posthog = yield* PosthogTest;
      const jobs = yield* BackgroundJobsTest;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const { connectionId, linkNonce, token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
      });

      const chosen = yield* chooseDiscordChannel({
        nonce,
        channelId: channels.launch.id,
        defaultTagId: Option.none(),
      });

      const link = readOnlyUrl({ id: connectionId, secret: { linkNonce } });
      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });
      const peer = yield* db.teamConnectionPeer.findFirstOrThrow({
        where: { connectionId, kind: "discord" },
        include: { chatInstallation: true, chatSecret: true },
      });
      const [webhook] = yield* emulator.webhooks(channels.launch.id);
      const [notice] = yield* postedMessages(channels.launch.id);
      const sealed = yield* encryption.decryptDiscordConnectWebhookToken({
        peerId: peer.id,
        envelope: peer.chatSecret?.webhookTokenEnvelope ?? "",
      });

      expect(chosen).toStrictEqual({ readOnlyUrl: link, channelName: "launch" });
      expect(peer).toMatchObject({
        role: "peer",
        status: "active",
        displayName: "Acme",
        chatChannelId: channels.launch.id,
        chatChannelName: "launch",
        chatChannelKind: "text",
        chatDefaultTagId: null,
        chatNoticeMessageId: notice?.id,
        chatCursorMessageId: notice?.id,
        chatInstallation: { status: "active" },
        chatSecret: { webhookId: webhook?.id },
      });
      expect(webhook?.name).toBe(DISCORD_CONNECT_WEBHOOK_NAME);
      expect(Redacted.value(sealed)).toBe(webhook?.token);
      expect(peer.chatSecret?.webhookTokenEnvelope).not.toContain(webhook?.token);
      expect(notice).toMatchObject({ authorId: DISCORD_BOT_USER_ID, pinned: true });
      expect(notice?.content).toContain(`**This channel is connected to ${organization.name}'s`);
      expect(notice?.content).toContain("`/reintersect disconnect`");
      expect(notice?.content).toContain("`/reintersect forget-me`");
      expect(notice?.components).toMatchObject([
        { type: 1, components: [{ type: 2, style: 5, url: link }] },
      ]);
      expect(yield* emulator.pins(channels.launch.id)).toStrictEqual([notice?.id]);
      expect(yield* db.connectInvite.findUniqueOrThrow({ where: { id: token } })).toMatchObject({
        consumedByPeerId: peer.id,
      });
      expect(
        yield* db.teamConnection.findUniqueOrThrow({ where: { id: connectionId } }),
      ).toMatchObject({ status: "active" });
      expect(
        Array.filter(
          yield* jobs.getScheduledJobs,
          ({ jobId }) => jobId === "connect-chat-roster-sync",
        ),
      ).toMatchObject([{ payload: { peerId: peer.id } }]);

      const captures = yield* posthog.getCapturedEvents;

      expect(
        Array.filter(captures, ({ event }) => event === "connect_chat_installed"),
      ).toMatchObject([
        {
          properties: {
            target_connection_id: connectionId,
            provider: "discord",
            channel_kind: "text",
            private_channel: false,
            resumed: false,
          },
        },
      ]);
      expect(
        Array.filter(captures, ({ event }) => event === "circle_connection_peer_joined"),
      ).toMatchObject([{ properties: { peer_kind: "discord", via: "invite" } }]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("opens the notice as a forum post with the tag the forum requires", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const { connectionId, token } = yield* seedSlackInvite;
      const [urgent] = channels.triage.availableTags;

      const peer = yield* connectDiscordChannel({
        connectionId,
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
        channelId: channels.triage.id,
        defaultTagId: urgent?.id,
      });

      const organization = yield* db.organization.findUniqueOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });
      const [post] = yield* emulator.threads(channels.triage.id);

      expect(peer).toMatchObject({
        chatChannelKind: "forum",
        chatDefaultTagId: urgent?.id,
        chatNoticeMessageId: post?.id,
        chatCursorMessageId: post?.id,
      });
      expect(post?.name).toBe(`This forum is connected to ${organization.name} on Reintersect`);
      expect(
        Option.map(
          Option.flatMap(Option.fromNullable(post), ({ thread }) => thread),
          ({ appliedTags }) => appliedTags,
        ),
      ).toStrictEqual(Option.some([urgent?.id]));
      expect(yield* emulator.pins(post?.id ?? "")).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("refuses a required-tag forum without a usable tag and creates no webhook", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const { connectionId, token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
      });
      const [, staff] = channels.triage.availableTags;

      const choose = (defaultTagId: Option.Option<string>) =>
        Effect.exit(chooseDiscordChannel({ nonce, channelId: channels.triage.id, defaultTagId }));

      const tagRequired = Exit.fail(
        new ConnectDiscordChannelUnavailableError({ reason: "tag_required" }),
      );

      expect(yield* choose(Option.none())).toStrictEqual(tagRequired);
      expect(yield* choose(Option.fromNullable(staff?.id))).toStrictEqual(tagRequired);
      expect(yield* emulator.webhooks(channels.triage.id)).toStrictEqual([]);
      expect(yield* db.teamConnectionPeer.count({ where: { connectionId, kind: "discord" } })).toBe(
        0,
      );
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("reports a private forum as private in the install analytics", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;
      const posthog = yield* PosthogTest;

      const { ada, guild } = yield* seedDiscordGuild;
      const { ViewChannel } = DiscordApi.PermissionFlagsBits;
      const partners = yield* emulator.seedChannel({
        guildId: guild.id,
        name: "partner-ideas",
        kind: "forum",
        overwrites: [
          { id: guild.id, type: "role", deny: ViewChannel },
          { id: DISCORD_BOT_USER_ID, type: "member", allow: ViewChannel },
        ],
      });
      const { connectionId, token } = yield* seedSlackInvite;

      yield* connectDiscordChannel({
        connectionId,
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
        channelId: partners.id,
      });

      expect(
        Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "connect_chat_installed",
        ),
      ).toMatchObject([{ properties: { channel_kind: "forum", private_channel: true } }]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("refuses a channel where the bot is missing a permission", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { ada, guild } = yield* seedDiscordGuild;
      const quiet = yield* emulator.seedChannel({
        guildId: guild.id,
        name: "quiet",
        overwrites: [
          {
            id: DISCORD_BOT_USER_ID,
            type: "member",
            deny: DiscordApi.PermissionFlagsBits.PinMessages,
          },
        ],
      });
      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
      });

      expect(
        yield* Effect.exit(
          chooseDiscordChannel({ nonce, channelId: quiet.id, defaultTagId: Option.none() }),
        ),
      ).toStrictEqual(
        Exit.fail(new ConnectDiscordChannelUnavailableError({ reason: "missing_permissions" })),
      );
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("refuses a channel the installer can't see and creates no webhook", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { guild } = yield* seedDiscordGuild;
      const grace = yield* emulator.seedMember({ guildId: guild.id, username: "grace" });
      const backroom = yield* emulator.seedChannel({
        guildId: guild.id,
        name: "backroom",
        overwrites: [
          { id: guild.id, type: "role", deny: DiscordApi.PermissionFlagsBits.ViewChannel },
          {
            id: DISCORD_BOT_USER_ID,
            type: "member",
            allow: DiscordApi.PermissionFlagsBits.ViewChannel,
          },
        ],
      });
      const { token } = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: token,
        installerId: grace.id,
        guildId: guild.id,
      });

      expect(
        yield* Effect.exit(
          chooseDiscordChannel({ nonce, channelId: backroom.id, defaultTagId: Option.none() }),
        ),
      ).toStrictEqual(
        Exit.fail(new ConnectDiscordChannelUnavailableError({ reason: "not_found" })),
      );
      expect(yield* emulator.webhooks(backroom.id)).toEqual([]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("refuses a channel another connection holds and removes the spare webhook", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels } = yield* seedConnectedLaunch;
      const second = yield* seedSlackInvite;
      const { nonce } = yield* installDiscordFromInvite({
        inviteToken: second.token,
        installerId: ada.id,
        guildId: guild.id,
      });

      const exit = yield* Effect.exit(
        chooseDiscordChannel({ nonce, channelId: channels.launch.id, defaultTagId: Option.none() }),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new ConnectDiscordChannelUnavailableError({ reason: "connected_elsewhere" })),
      );
      expect(yield* emulator.webhooks(channels.launch.id)).toHaveLength(1);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("resumes a paused peer on the same channel with a fresh webhook", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;
      const posthog = yield* PosthogTest;

      const { ada, guild, channels, invite, peer } = yield* seedConnectedLaunch;
      const { nonce } = yield* pauseAndReinstall({
        connectionId: invite.connectionId,
        installerId: ada.id,
        guildId: guild.id,
      });

      yield* chooseDiscordChannel({
        nonce,
        channelId: channels.launch.id,
        defaultTagId: Option.none(),
      });

      const resumed = yield* db.teamConnectionPeer.findUniqueOrThrow({
        where: { id: peer.id },
        include: { chatSecret: true },
      });
      const webhooks = yield* emulator.webhooks(channels.launch.id);

      expect(resumed).toMatchObject({ status: "active", statusReason: null, pausedUntil: null });
      expect(Array.map(webhooks, ({ id }) => id)).toStrictEqual([resumed.chatSecret?.webhookId]);
      expect(resumed.chatSecret?.webhookId).not.toBe(peer.chatSecret?.webhookId);
      expect(yield* emulator.pins(channels.launch.id)).toStrictEqual([resumed.chatNoticeMessageId]);
      expect(
        Array.map(
          Array.filter(
            yield* posthog.getCapturedEvents,
            ({ event }) => event === "connect_chat_installed",
          ),
          ({ properties }) => properties?.resumed,
        ),
      ).toStrictEqual([false, true]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("replaces a paused peer on another channel and retires its channel", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels, invite, peer } = yield* seedConnectedLaunch;
      const { nonce } = yield* pauseAndReinstall({
        connectionId: invite.connectionId,
        installerId: ada.id,
        guildId: guild.id,
      });

      yield* chooseDiscordChannel({
        nonce,
        channelId: channels.news.id,
        defaultTagId: Option.none(),
      });

      const peers = yield* db.teamConnectionPeer.findMany({
        where: { connectionId: invite.connectionId, kind: "discord" },
        orderBy: { createdAt: "asc" },
      });
      const launchMessages = yield* postedMessages(channels.launch.id);

      expect(peers).toMatchObject([
        { id: peer.id, status: "revoked", statusReason: "replaced" },
        { chatChannelId: channels.news.id, status: "active" },
      ]);
      expect(yield* emulator.webhooks(channels.launch.id)).toStrictEqual([]);
      expect(yield* db.connectChatPeerSecret.count({ where: { peerId: peer.id } })).toBe(0);
      expect(launchMessages.at(-1)?.content).toContain("is no longer connected");
      expect(yield* emulator.pins(channels.launch.id)).toStrictEqual([launchMessages.at(-1)?.id]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("makes the circle conversations only when a forum connects", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const { teamId, connectionId, token } = yield* seedSlackInvite;
      const [urgent] = channels.triage.availableTags;

      yield* connectDiscordChannel({
        connectionId,
        inviteToken: token,
        installerId: ada.id,
        guildId: guild.id,
        channelId: channels.triage.id,
        defaultTagId: urgent?.id,
      });

      const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });

      expect(team.kind).toBe("posts");
      expect(
        Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "circle_kind_changed",
        ),
      ).toMatchObject([{ properties: { from_kind: "chat", to_kind: "posts", via: "connect" } }]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("makes the circle chat again when a text channel replaces its forum", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const invite = yield* seedSlackInvite;
      const [urgent] = channels.triage.availableTags;

      yield* connectDiscordChannel({
        connectionId: invite.connectionId,
        inviteToken: invite.token,
        installerId: ada.id,
        guildId: guild.id,
        channelId: channels.triage.id,
        defaultTagId: urgent?.id,
      });

      const { nonce } = yield* pauseAndReinstall({
        connectionId: invite.connectionId,
        installerId: ada.id,
        guildId: guild.id,
      });

      yield* chooseDiscordChannel({
        nonce,
        channelId: channels.launch.id,
        defaultTagId: Option.none(),
      });

      const team = yield* db.team.findUniqueOrThrow({ where: { id: invite.teamId } });

      expect(team.kind).toBe("chat");
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );
});
