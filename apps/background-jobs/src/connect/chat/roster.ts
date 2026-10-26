import type {
  SyncChatChannelRosterOptions,
  SyncChatRosterOptions,
} from "#connect/chat/rosterTypes";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Array, Effect, Match, Option } from "effect";
import { ChatRosterSyncOutcome } from "#connect/chat/rosterTypes";
import { syncDiscordRoster } from "#connect/discord/roster";
import { syncSlackRoster } from "#connect/slack/roster";

const skipped = ChatRosterSyncOutcome.Skipped;

export const syncChatRoster = Effect.fn("connect.chat.roster.sync")(function* ({
  peerId,
  externalUserIds,
}: SyncChatRosterOptions) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer.findUnique({
    where: { id: peerId },
    select: {
      kind: true,
      status: true,
      chatInstallationId: true,
      chatChannelId: true,
      rosterFrozenAt: true,
      chatInstallation: { select: { botUserId: true } },
    },
  });

  if (peer === null) return skipped({ reason: "peer_missing" });
  if (peer.rosterFrozenAt !== null) return skipped({ reason: "roster_frozen" });
  if (!Array.contains(CONNECT_RECEIVING_PEER_STATUSES, peer.status)) {
    return skipped({ reason: "peer_ended" });
  }

  const channel = Option.all({
    installationId: Option.fromNullable(peer.chatInstallationId),
    channelId: Option.fromNullable(peer.chatChannelId),
    connectBotUserId: Option.fromNullable(peer.chatInstallation?.botUserId),
  });
  const syncChannel = <E, R>(
    sync: (options: SyncChatChannelRosterOptions) => Effect.Effect<ChatRosterSyncOutcome, E, R>,
  ) =>
    Option.match(channel, {
      onNone: () => Effect.succeed(skipped({ reason: "channel_missing" })),
      onSome: (found) => sync({ peerId, externalUserIds, ...found }),
    });

  return yield* Match.value(peer.kind).pipe(
    Match.when("slack", () => syncChannel(syncSlackRoster)),
    Match.when("discord", () => syncChannel(syncDiscordRoster)),
    Match.when("reintersect", () => Effect.succeed(skipped({ reason: "not_chat_peer" }))),
    Match.exhaustive,
  );
});
