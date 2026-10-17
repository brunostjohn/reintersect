import type {
  DiscordGatewayConnectOptions,
  DiscordGatewayDispatch,
  DiscordGatewayHandle,
  DiscordGatewaySessionStore,
  DiscordTransport,
} from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { DiscordGatewayConnector } from "@reintersect/effect/services/discordGateway";
import {
  DISCORD_EMULATOR_CONNECT_APP,
  DiscordEmulatorTestLayer,
  DiscordGatewayEmulatorTestLayer,
} from "@reintersect/effect/test/discordEmulator";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { type ConfigError, ConfigProvider, Effect, Layer, Option, Queue } from "effect";
import { DiscordGuildCache } from "#connect/discord/gateway/cache";
import { ConnectDiscordGatewayRuntime } from "#connect/discord/gateway/live";
import { DiscordConnectedPeers } from "#connect/discord/gateway/peers";
import { DiscordRosterHooksNoop } from "#connect/discord/gateway/rosterHooks";

export const CONNECTION_ID = "discord-gateway-connection";

export const HOST_PEER_ID = "discord-gateway-host";

export const DISCORD_PEER_ID = "discord-gateway-peer";

export const INSTALLATION_ID = "discord-gateway-installation";

const HOST_TEAM_ID = "discord-gateway-team";

export const GATEWAY_FLOW_TIMEOUT = 60_000;

export interface StubConnection {
  readonly contender: string;
  readonly push: (dispatch: DiscordGatewayDispatch) => Effect.Effect<void>;
  readonly session: DiscordGatewaySessionStore;
}

export const GatewayTestBase = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  DiscordEmulatorTestLayer,
);

export const GatewaySocketTestBase = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  RedisTestLayer,
  DiscordGatewayEmulatorTestLayer,
);

export const stubConnector = (contender: string, connections: Queue.Enqueue<StubConnection>) =>
  Layer.succeed(
    DiscordGatewayConnector,
    DiscordGatewayConnector.make({
      connect: <R>({ onDispatch, session }: DiscordGatewayConnectOptions<R>) =>
        Effect.gen(function* () {
          const context = yield* Effect.context<R>();

          yield* Queue.offer(connections, {
            contender,
            session,
            push: (dispatch) => Effect.provide(onDispatch(dispatch), context),
          });

          return {
            requestGuildMembers: (_guildId: string) => Effect.void,
            failed: Effect.never,
          } satisfies DiscordGatewayHandle;
        }),
    }),
  );

interface GatewayRuntimeOptions {
  readonly connector: Layer.Layer<
    DiscordGatewayConnector,
    ConfigError.ConfigError,
    DiscordTransport
  >;
  readonly token: Option.Option<string>;
}

export const gatewayRuntime = ({ connector, token }: GatewayRuntimeOptions) =>
  ConnectDiscordGatewayRuntime.pipe(
    Layer.provide(
      Layer.mergeAll(
        DiscordGuildCache.Default,
        DiscordConnectedPeers.Default,
        DiscordRosterHooksNoop,
        connector,
      ),
    ),
    Layer.provide(
      Layer.setConfigProvider(
        ConfigProvider.fromMap(
          new Map(
            Option.toArray(
              Option.map(token, (value) => ["DISCORD_CONNECT_BOT_TOKEN", value] as const),
            ),
          ),
        ),
      ),
    ),
  );

interface SeedDiscordConnectionOptions {
  readonly guildId: string;
  readonly channelId: string;
  readonly cursorMessageId?: string;
}

export const seedDiscordConnection = Effect.fn("test.discordGateway.seedConnection")(function* ({
  guildId,
  channelId,
  cursorMessageId,
}: SeedDiscordConnectionOptions) {
  const db = yield* PrismaService;

  yield* db.team.create({
    data: {
      id: HOST_TEAM_ID,
      name: "Launch",
      emoji: "🚀",
      slug: HOST_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
      head: { create: { createdAt: new Date() } },
    },
  });
  yield* db.connectChatInstallation.create({
    data: {
      id: INSTALLATION_ID,
      provider: "discord",
      organizationId: REINTERSECT_ORG_ID,
      externalWorkspaceId: guildId,
      externalWorkspaceName: "Acme",
      appId: DISCORD_EMULATOR_CONNECT_APP.clientId,
      botUserId: DISCORD_EMULATOR_CONNECT_APP.clientId,
      installedByExternalUserId: "installer",
      status: "active",
    },
  });
  yield* db.teamConnection.create({
    data: {
      id: CONNECTION_ID,
      status: "active",
      hostPeerId: HOST_PEER_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      secret: { create: { linkNonce: "discord-gateway-nonce" } },
    },
  });
  yield* db.teamConnectionPeer.createMany({
    data: [
      {
        id: HOST_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "reintersect",
        role: "host",
        status: "active",
        teamId: HOST_TEAM_ID,
        organizationId: REINTERSECT_ORG_ID,
        displayName: "Reintersect",
      },
      {
        id: DISCORD_PEER_ID,
        connectionId: CONNECTION_ID,
        kind: "discord",
        role: "peer",
        status: "active",
        chatInstallationId: INSTALLATION_ID,
        chatChannelId: channelId,
        chatChannelName: "launch",
        chatChannelKind: "text",
        chatCursorMessageId: cursorMessageId,
        displayName: "Acme",
      },
    ],
  });
});

export const seedMirroredMessage = Effect.fn("test.discordGateway.seedMirrored")(function* (
  messageId: string,
) {
  const db = yield* PrismaService;

  yield* db.connectObject.create({
    data: {
      connectionId: CONNECTION_ID,
      originPeerId: DISCORD_PEER_ID,
      kind: "post",
      originRowId: messageId,
      replicas: { create: { peerId: DISCORD_PEER_ID, chatMessageId: messageId } },
    },
  });
});
