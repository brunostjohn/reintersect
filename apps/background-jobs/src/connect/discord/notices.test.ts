import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect } from "@reintersect/effect/services";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { postDiscordConversionNotice } from "#connect/discord/notices";
import {
  CONNECTION_ID,
  DISCORD_PEER_ID,
  DiscordDeliveryTestLayer,
  INSTALLATION_ID,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";

const CONVERTED_PEER_ID = "discord-converted";

const TARGET = { chatPeerId: DISCORD_PEER_ID, convertedPeerId: CONVERTED_PEER_ID };

const convertedConnection = Effect.gen(function* () {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const seeded = yield* setupDiscordConnection("launch");
  const notice = yield* discord.createBotMessage({
    channelId: seeded.channel.id,
    content: "Connected",
    allowedMentions: { users: [] },
  });

  yield* discord.pinMessage({ channelId: seeded.channel.id, messageId: notice.id });
  yield* db.teamConnectionPeer.update({
    where: { id: DISCORD_PEER_ID },
    data: {
      status: "disconnected",
      statusReason: "converted",
      chatNoticeMessageId: notice.id,
    },
  });
  yield* db.teamConnectionPeer.create({
    data: {
      id: CONVERTED_PEER_ID,
      connectionId: CONNECTION_ID,
      kind: "reintersect",
      role: "peer",
      status: "active",
      organizationId: REINTERSECT_ORG_ID,
      displayName: "Acme",
      convertedFromPeerId: DISCORD_PEER_ID,
    },
  });

  return { ...seeded, noticeId: notice.id };
});

describe("postDiscordConversionNotice", () => {
  it.effect("posts and pins the moved notice, then releases the channel and the server", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;

      const { channel, guild, bot, noticeId } = yield* convertedConnection;

      yield* postDiscordConversionNotice(TARGET);

      const messages = yield* emulator.messages(channel.id);
      const moved = Option.getOrThrow(
        Array.findFirst(messages, ({ content }) => content.startsWith("This conversation")),
      );
      const pins = yield* emulator.pins(channel.id);
      const webhooks = yield* emulator.webhooks(channel.id);
      const members = yield* emulator.members(guild.id);
      const peer = yield* db.teamConnectionPeer.findUniqueOrThrow({
        where: { id: DISCORD_PEER_ID },
        select: { chatNoticeMessageId: true },
      });
      const installation = yield* db.connectChatInstallation.findUniqueOrThrow({
        where: { id: INSTALLATION_ID },
        select: { status: true },
      });
      const secret = yield* db.connectChatPeerSecret.findUnique({
        where: { peerId: DISCORD_PEER_ID },
      });

      expect(moved.content).toMatch(
        /^This conversation moved to Reintersect\. Ask .+ for access\.$/u,
      );
      expect(pins).toEqual([moved.id]);
      expect(Array.contains(pins, noticeId)).toBe(false);
      expect(peer.chatNoticeMessageId).toBe(moved.id);
      expect(webhooks).toEqual([]);
      expect(Array.map(members, ({ userId }) => userId)).not.toContain(bot.userId);
      expect(installation.status).toBe("revoked");
      expect(secret).toBeNull();
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );

  it.effect("skips a peer that was not converted", () =>
    Effect.gen(function* () {
      const emulator = yield* DiscordEmulator;

      const { channel } = yield* setupDiscordConnection("launch");

      yield* postDiscordConversionNotice(TARGET);

      expect(yield* emulator.messages(channel.id)).toEqual([]);
    }).pipe(Effect.provide(DiscordDeliveryTestLayer)),
  );
});
