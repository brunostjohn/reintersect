import type { DiscordConnectedPeer } from "#connect/discord/gateway/types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Clock, Duration, Effect, Option, Ref } from "effect";

export const DISCORD_PEER_SNAPSHOT_TTL = Duration.seconds(30);

export const DISCORD_PEER_MISS_REFRESH = Duration.seconds(5);

const RECEIVING_INSTALLATION_STATUSES = ["active", "pendingChannel"] as const;

interface PeerSnapshot {
  readonly loadedAt: number;
  readonly peers: ReadonlyArray<DiscordConnectedPeer>;
}

export interface ConnectedChannelKey {
  readonly guildId: string;
  readonly channelId: string;
}

export class DiscordConnectedPeers extends Effect.Service<DiscordConnectedPeers>()(
  "@reintersect/background-jobs/connect/DiscordConnectedPeers",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const snapshot = yield* Ref.make(Option.none<PeerSnapshot>());

      const load = db.teamConnectionPeer
        .findMany({
          where: {
            kind: "discord",
            status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
            chatChannelId: { not: null },
            chatInstallation: {
              provider: "discord",
              status: { in: [...RECEIVING_INSTALLATION_STATUSES] },
            },
          },
          select: {
            id: true,
            chatChannelId: true,
            chatChannelKind: true,
            chatCursorMessageId: true,
            joinedAt: true,
            createdAt: true,
            chatInstallation: { select: { id: true, externalWorkspaceId: true } },
          },
          orderBy: { createdAt: "asc" },
        })
        .pipe(
          Effect.map(
            Array.filterMap(({ id, chatChannelId, chatInstallation, ...peer }) =>
              Option.map(
                Option.all({
                  channelId: Option.fromNullable(chatChannelId),
                  installation: Option.fromNullable(chatInstallation),
                }),
                ({ channelId, installation }): DiscordConnectedPeer => ({
                  peerId: id,
                  installationId: installation.id,
                  guildId: installation.externalWorkspaceId,
                  channelId,
                  channelKind: Option.fromNullable(peer.chatChannelKind),
                  cursorMessageId: Option.fromNullable(peer.chatCursorMessageId),
                  connectedAt: peer.joinedAt ?? peer.createdAt,
                }),
              ),
            ),
          ),
          Effect.withSpan("connect.discord.gateway.peers.load"),
        );

      const refresh = Effect.gen(function* () {
        const peers = yield* load;
        const loadedAt = yield* Clock.currentTimeMillis;

        yield* Ref.set(snapshot, Option.some({ loadedAt, peers }));

        return peers;
      });

      const within = Effect.fn("connect.discord.gateway.peers.within")(function* (
        maxAge: Duration.Duration,
      ) {
        const now = yield* Clock.currentTimeMillis;
        const fresh = Option.filter(
          yield* Ref.get(snapshot),
          ({ loadedAt }) => now - loadedAt < Duration.toMillis(maxAge),
        );

        return yield* Option.match(fresh, {
          onNone: () => refresh,
          onSome: ({ peers }) => Effect.succeed(peers),
        });
      });

      const matching = Effect.fn("connect.discord.gateway.peers.matching")(function* (
        predicate: (peer: DiscordConnectedPeer) => boolean,
      ) {
        const cached = Array.filter(yield* within(DISCORD_PEER_SNAPSHOT_TTL), predicate);

        if (Array.isNonEmptyReadonlyArray(cached)) return cached;

        return Array.filter(yield* within(DISCORD_PEER_MISS_REFRESH), predicate);
      });

      return {
        refresh,
        forChannel: ({ guildId, channelId }: ConnectedChannelKey) =>
          matching((peer) => peer.guildId === guildId && peer.channelId === channelId),
        forGuild: (guildId: string) => matching((peer) => peer.guildId === guildId),
        hasGuild: (guildId: string) =>
          Effect.map(
            matching((peer) => peer.guildId === guildId),
            Array.isNonEmptyReadonlyArray,
          ),
        expire: Ref.set(snapshot, Option.none()),
      };
    }),
  },
) {}
