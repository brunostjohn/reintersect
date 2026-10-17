import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID } from "@reintersect/database/seedIds";
import { DiscordEmulator } from "@reintersect/effect/test/discordEmulator";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { Array, Effect, Layer, Option } from "effect";
import {
  connectDiscordChannel,
  DiscordConnectTestLayer,
  seedDiscordGuild,
} from "#connect/discord/testFixtures";
import { createInvite } from "#connect/invite";
import { chooseChannel } from "#connect/slackChannels";
import { installSlackFromInvite, seedSlackInvite } from "#connect/slackTestFixtures";
import { readOnlyKey } from "#connect/testFixtures";
import { loadViewGate } from "#connect/viewAuth/gate";
import { planChatPeer } from "./activation";

const ChatActivationTestLayer = Layer.mergeAll(
  DiscordConnectTestLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const seedPausedDiscordPeer = Effect.gen(function* () {
  const db = yield* PrismaService;

  const { ada, guild, channels } = yield* seedDiscordGuild;
  const invite = yield* seedSlackInvite;
  const peer = yield* connectDiscordChannel({
    connectionId: invite.connectionId,
    inviteToken: invite.token,
    installerId: ada.id,
    guildId: guild.id,
    channelId: channels.launch.id,
  });

  yield* db.teamConnectionPeer.update({
    where: { id: peer.id },
    data: { status: "paused", statusReason: "bot_removed", pausedUntil: new Date(86_400_000) },
  });

  return { guild, channels, invite, peer };
});

describe("planChatPeer", () => {
  it.effect("resumes the paused peer on the same channel and replaces every other one", () =>
    Effect.gen(function* () {
      const { guild, channels, invite, peer } = yield* seedPausedDiscordPeer;

      const same = yield* planChatPeer({
        connectionId: invite.connectionId,
        provider: "discord",
        externalWorkspaceId: guild.id,
        channelId: channels.launch.id,
      });
      const slack = yield* planChatPeer({
        connectionId: invite.connectionId,
        provider: "slack",
        externalWorkspaceId: guild.id,
        channelId: channels.launch.id,
      });

      expect(same).toStrictEqual({
        peerId: peer.id,
        resume: true,
        staleWebhookId: Option.fromNullable(peer.chatSecret?.webhookId),
        replaced: [],
      });
      expect(slack).toMatchObject({
        resume: false,
        staleWebhookId: Option.none(),
        replaced: [{ id: peer.id, kind: "discord" }],
      });
      expect(slack.peerId).not.toBe(peer.id);
    }).pipe(Effect.provide(ChatActivationTestLayer)),
  );
});

describe("activating a Slack peer over a paused Discord peer", () => {
  it.effect("revokes the Discord peer, retires its channel and gates viewers through Slack", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const emulator = yield* DiscordEmulator;
      const posthog = yield* PosthogTest;

      const { channels, invite, peer } = yield* seedPausedDiscordPeer;
      const { token } = yield* createInvite({
        connectionId: invite.connectionId,
        memberId: BRUNO_MEMBER_ID,
      });
      const { nonce } = yield* installSlackFromInvite(token);

      yield* chooseChannel({ nonce, channelId: "C0GENERAL" });

      const peers = yield* db.teamConnectionPeer.findMany({
        where: { connectionId: invite.connectionId, role: "peer" },
        orderBy: { createdAt: "asc" },
      });
      const gate = yield* loadViewGate({
        connectionId: invite.connectionId,
        key: readOnlyKey({ id: invite.connectionId, secret: { linkNonce: invite.linkNonce } }),
        purpose: "og",
      });

      expect(peers).toMatchObject([
        { id: peer.id, kind: "discord", status: "revoked", statusReason: "replaced" },
        { kind: "slack", status: "active", chatChannelId: "C0GENERAL" },
      ]);
      expect(peers[0]?.rosterFrozenAt).not.toBeNull();
      expect(yield* emulator.webhooks(channels.launch.id)).toStrictEqual([]);
      expect(yield* db.connectChatPeerSecret.count({ where: { peerId: peer.id } })).toBe(0);
      expect(gate).toMatchObject({ provider: "slack", state: "open" });
      expect(
        Array.filter(
          yield* posthog.getCapturedEvents,
          ({ event }) => event === "circle_connection_disconnected",
        ),
      ).toMatchObject([{ properties: { peer_kind: "discord", reason: "replaced" } }]);
    }).pipe(Effect.provide(ChatActivationTestLayer)),
  );
});
