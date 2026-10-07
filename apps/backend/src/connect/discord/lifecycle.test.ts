import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { Array, Effect, Option } from "effect";
import { finalizeChatPeerDisconnect } from "#connect/chat/lifecycle";
import { disconnectPeer, markPeerDisconnected } from "#connect/peers";
import { seedSlackInvite } from "#connect/slackTestFixtures";
import { BRUNO_PAID } from "#connect/testFixtures";
import {
  connectDiscordChannel,
  DISCORD_BOT_USER_ID,
  DiscordConnectTestLayer,
  postedMessages,
  seedDiscordGuild,
} from "./testFixtures";

interface ConnectInNewCircleOptions {
  readonly channelId: string;
  readonly installerId: string;
  readonly guildId: string;
}

const connectInNewCircle = ({ channelId, installerId, guildId }: ConnectInNewCircleOptions) =>
  Effect.gen(function* () {
    const invite = yield* seedSlackInvite;

    const peer = yield* connectDiscordChannel({
      connectionId: invite.connectionId,
      inviteToken: invite.token,
      installerId,
      guildId,
      channelId,
    });

    return { invite, peer };
  });

const botMembers = (guildId: string) =>
  Effect.flatMap(DiscordEmulator, (emulator) => emulator.members(guildId)).pipe(
    Effect.map(Array.filter(({ userId }) => userId === DISCORD_BOT_USER_ID)),
  );

describe("finalizeChatPeerDisconnect for a Discord peer", () => {
  it.effect("posts the final notice, drops the webhook, freezes the roster and leaves", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const { invite, peer } = yield* connectInNewCircle({
        channelId: channels.launch.id,
        installerId: ada.id,
        guildId: guild.id,
      });

      yield* disconnectPeer({
        connectionId: invite.connectionId,
        peerId: peer.id,
        by: "host",
        paid: BRUNO_PAID,
      });

      const messages = yield* postedMessages(channels.launch.id);
      const disconnected = yield* db.teamConnectionPeer.findUniqueOrThrow({
        where: { id: peer.id },
        include: { chatInstallation: true },
      });

      expect(Array.map(messages, ({ pinned }) => pinned)).toStrictEqual([false, true]);
      expect(messages.at(-1)?.content).toContain("is no longer connected");
      expect(messages.at(-1)?.components).toStrictEqual([]);
      expect(yield* emulator.webhooks(channels.launch.id)).toStrictEqual([]);
      expect(yield* db.connectChatPeerSecret.count({ where: { peerId: peer.id } })).toBe(0);
      expect(disconnected).toMatchObject({
        status: "disconnected",
        statusReason: "disconnected_by_host",
        chatNoticeMessageId: messages.at(-1)?.id,
        chatInstallation: { status: "revoked" },
      });
      expect(disconnected.rosterFrozenAt).not.toBeNull();
      expect(yield* botMembers(guild.id)).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("stays in the server while another connection still uses it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const first = yield* connectInNewCircle({
        channelId: channels.launch.id,
        installerId: ada.id,
        guildId: guild.id,
      });

      yield* connectInNewCircle({
        channelId: channels.news.id,
        installerId: ada.id,
        guildId: guild.id,
      });
      yield* markPeerDisconnected({ peerId: first.peer.id, by: "peer" });
      yield* finalizeChatPeerDisconnect({
        peer: { id: first.peer.id, kind: "discord" },
        by: "peer",
      });

      expect(yield* emulator.webhooks(channels.launch.id)).toStrictEqual([]);
      expect(yield* emulator.webhooks(channels.news.id)).toHaveLength(1);
      expect(yield* botMembers(guild.id)).toHaveLength(1);
      expect(
        yield* db.connectChatInstallation.findUniqueOrThrow({
          where: { id: first.peer.chatInstallationId ?? "" },
        }),
      ).toMatchObject({ status: "active" });
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("turns the forum notice post into the disconnected notice", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { ada, guild, channels } = yield* seedDiscordGuild;
      const { peer } = yield* connectInNewCircle({
        channelId: channels.ideas.id,
        installerId: ada.id,
        guildId: guild.id,
      });

      const organization = yield* db.organization.findFirstOrThrow({
        where: { id: REINTERSECT_ORG_ID },
      });
      const postId = peer.chatNoticeMessageId ?? "";

      yield* markPeerDisconnected({ peerId: peer.id, by: "host" });
      yield* finalizeChatPeerDisconnect({ peer: { id: peer.id, kind: "discord" }, by: "host" });

      const notice = Option.getOrNull(yield* emulator.message(postId, postId));

      expect(yield* emulator.threads(channels.ideas.id)).toMatchObject([
        { id: postId, name: `This forum was connected to ${organization.name} on Reintersect` },
      ]);
      expect(notice?.content).toContain("is no longer connected");
      expect(notice?.components).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );
});
