import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DiscordEmulator,
} from "@reintersect/effect/test/discordEmulator";
import { Array, Effect } from "effect";
import {
  connectDiscordChannel,
  DISCORD_BOT_USER_ID,
  DiscordConnectTestLayer,
  seedDiscordGuild,
} from "#connect/discord/testFixtures";
import { markPeerDisconnected } from "#connect/peers";
import { seedSandboxSlackInvite, seedSlackInvite } from "#connect/slackTestFixtures";
import { finalizeChatPeerDisconnect } from "./lifecycle";

interface SeedNeighbourOptions {
  readonly guildId: string;
  readonly channelId: string;
  readonly appId: string;
  readonly status: "active" | "paused";
}

const seedNeighbourPeer = ({ guildId, channelId, appId, status }: SeedNeighbourOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { connectionId } = yield* seedSandboxSlackInvite;
    const installation = yield* db.connectChatInstallation.create({
      data: {
        provider: "discord",
        organizationId: SANDBOX_ORG_ID,
        externalWorkspaceId: guildId,
        externalWorkspaceName: "Acme",
        appId,
        botUserId: DISCORD_BOT_USER_ID,
        status: "active",
        installedByExternalUserId: "ada",
      },
    });

    yield* db.teamConnectionPeer.create({
      data: {
        id: createId(),
        connectionId,
        kind: "discord",
        role: "peer",
        status,
        displayName: "Acme",
        chatInstallationId: installation.id,
        chatChannelId: channelId,
        chatChannelKind: "text",
      },
    });
  });

const connectAndDisconnectLaunch = Effect.gen(function* () {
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

  return {
    guild,
    channels,
    peer,
    disconnect: markPeerDisconnected({ peerId: peer.id, by: "host" }).pipe(
      Effect.andThen(
        finalizeChatPeerDisconnect({ peer: { id: peer.id, kind: "discord" }, by: "host" }),
      ),
      Effect.andThen(
        db.connectChatInstallation.findUniqueOrThrow({
          where: { id: peer.chatInstallationId ?? "" },
        }),
      ),
    ),
  };
});

const botMembers = (guildId: string) =>
  Effect.flatMap(DiscordEmulator, (emulator) => emulator.members(guildId)).pipe(
    Effect.map(Array.filter(({ userId }) => userId === DISCORD_BOT_USER_ID)),
  );

describe("finalizeChatPeerDisconnect", () => {
  it.effect("keeps the bot in a server while a paused peer of the same app waits there", () =>
    Effect.gen(function* () {
      const { guild, channels, disconnect } = yield* connectAndDisconnectLaunch;

      yield* seedNeighbourPeer({
        guildId: guild.id,
        channelId: channels.news.id,
        appId: DISCORD_EMULATOR_CONNECT_APP.clientId,
        status: "paused",
      });

      const installation = yield* disconnect;

      expect(installation).toMatchObject({ status: "revoked" });
      expect(yield* botMembers(guild.id)).toHaveLength(1);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );

  it.effect("leaves a server whose only other live peer belongs to another app", () =>
    Effect.gen(function* () {
      const { guild, channels, disconnect } = yield* connectAndDisconnectLaunch;

      yield* seedNeighbourPeer({
        guildId: guild.id,
        channelId: channels.news.id,
        appId: "retired-connect-app",
        status: "active",
      });

      const installation = yield* disconnect;

      expect(installation).toMatchObject({ status: "revoked" });
      expect(yield* botMembers(guild.id)).toStrictEqual([]);
    }).pipe(Effect.provide(DiscordConnectTestLayer)),
  );
});
