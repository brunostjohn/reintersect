import type { DiscordConnectedPeer, DiscordRosterHooksShape } from "#connect/discord/gateway/types";
import { PrismaService } from "@reintersect/database";
import {
  applyRosterLeave,
  CONNECT_ROSTER_SYNC_JOB_OPTIONS,
} from "@reintersect/effect/services/connect";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Context, Duration, Effect, Layer, Option } from "effect";
import { DiscordConnectedPeers } from "#connect/discord/gateway/peers";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const DISCORD_ROSTER_FULL_SYNC_WINDOW = Duration.minutes(1);

const DISCORD_ROSTER_MEMBER_SYNC_WINDOW = Duration.seconds(10);

const DISCORD_ROSTER_SYNC_GRACE = Duration.seconds(2);

export class DiscordRosterHooks extends Context.Tag(
  "@reintersect/background-jobs/connect/DiscordRosterHooks",
)<DiscordRosterHooks, DiscordRosterHooksShape>() {}

export const DiscordRosterHooksNoop = Layer.succeed(DiscordRosterHooks, {
  started: () => Effect.void,
  memberAdded: () => Effect.void,
  memberUpdated: () => Effect.void,
  memberRemoved: () => Effect.void,
  membersChunk: () => Effect.void,
  accessChanged: () => Effect.void,
});

interface DebouncedRosterSyncOptions {
  readonly payload: { readonly peerId: string; readonly externalUserIds?: ReadonlyArray<string> };
  readonly scope: string;
  readonly window: Duration.Duration;
}

export const DiscordRosterHooksLive = Layer.effect(
  DiscordRosterHooks,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const peers = yield* DiscordConnectedPeers;
    const schedule = yield* BackgroundJobs;

    const debouncedSync = Effect.fn("connect.discord.roster.scheduleSync")(function* ({
      payload,
      scope,
      window,
    }: DebouncedRosterSyncOptions) {
      const now = yield* Clock.currentTimeMillis;
      const windowMs = Duration.toMillis(window);
      const bucket = Math.floor(now / windowMs);

      yield* schedule("connect-chat-roster-sync", {
        payload,
        idempotencyKey: `${payload.peerId}-discord-${scope}-${bucket}`,
        delay: (bucket + 1) * windowMs - now + Duration.toMillis(DISCORD_ROSTER_SYNC_GRACE),
        ...CONNECT_ROSTER_SYNC_JOB_OPTIONS,
      });
    });

    const fullSyncs = (connected: ReadonlyArray<DiscordConnectedPeer>) =>
      Effect.forEach(
        connected,
        ({ peerId }) =>
          debouncedSync({
            payload: { peerId },
            scope: "full",
            window: DISCORD_ROSTER_FULL_SYNC_WINDOW,
          }),
        { discard: true },
      );

    const memberSyncs = (guildId: string, userId: string) =>
      peers.forGuild(guildId).pipe(
        Effect.flatMap((connected) =>
          Effect.forEach(
            connected,
            ({ peerId }) =>
              debouncedSync({
                payload: { peerId, externalUserIds: [userId] },
                scope: `member-${userId}`,
                window: DISCORD_ROSTER_MEMBER_SYNC_WINDOW,
              }),
            { discard: true },
          ),
        ),
        logAndIgnoreFailure({
          label: "Could not schedule a Discord roster member sync",
          context: { guildId },
        }),
      );

    return {
      started: () =>
        peers.refresh.pipe(
          Effect.flatMap(fullSyncs),
          logAndIgnoreFailure({ label: "Could not schedule Discord roster syncs on connect" }),
        ),
      memberAdded: ({ guildId, member }) => memberSyncs(guildId, member.user.id),
      memberUpdated: ({ guildId, member }) => memberSyncs(guildId, member.user.id),
      memberRemoved: ({ guildId, userId }) =>
        Effect.gen(function* () {
          const at = new Date(yield* Clock.currentTimeMillis);
          const connected = yield* peers.forGuild(guildId);

          yield* Effect.forEach(
            connected,
            ({ peerId }) => applyRosterLeave({ peerId, externalUserId: userId, at }),
            { discard: true },
          );
        }).pipe(
          Effect.provideService(PrismaService, db),
          logAndIgnoreFailure({
            label: "Could not remove a Discord roster member",
            context: { guildId },
          }),
        ),
      membersChunk: () => Effect.void,
      accessChanged: ({ guildId, channelId }) =>
        Option.match(channelId, {
          onNone: () => peers.forGuild(guildId),
          onSome: (id) => peers.forChannel({ guildId, channelId: id }),
        }).pipe(
          Effect.flatMap(fullSyncs),
          logAndIgnoreFailure({
            label: "Could not schedule Discord roster syncs after an access change",
            context: { guildId },
          }),
        ),
    } satisfies DiscordRosterHooksShape;
  }),
);
