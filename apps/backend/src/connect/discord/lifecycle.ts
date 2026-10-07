import type { RetiredChatChannel } from "#connect/chat/types";
import { retireOpenChatCallCards } from "@reintersect/background-jobs/services";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { ignoreDiscordFailure, postDiscordDisconnectedNotice } from "./notices";

const dbFailure = (message: string) => () => new DbError({ message });

const loadRetiringDiscordPeer = Effect.fn("connect.discord.loadRetiringPeer")(function* (
  peerId: string,
) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer
    .findFirst({
      where: { id: peerId, kind: "discord" },
      select: {
        id: true,
        chatChannelId: true,
        chatChannelKind: true,
        chatNoticeMessageId: true,
        chatInstallation: { select: { id: true, externalWorkspaceId: true, appId: true } },
        chatSecret: { select: { webhookId: true } },
        connection: {
          select: {
            peers: {
              where: { role: "host" },
              select: {
                displayName: true,
                team: { select: { name: true } },
                organization: { select: { name: true } },
              },
            },
          },
        },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Discord peer")));

  return Option.flatMap(Option.fromNullable(peer), (found) =>
    Option.all({
      installation: Option.fromNullable(found.chatInstallation),
      channelId: Option.fromNullable(found.chatChannelId),
      kind: Option.fromNullable(found.chatChannelKind),
      host: Array.head(found.connection.peers),
    }).pipe(
      Option.map(({ installation, channelId, kind, host }) => ({
        installation,
        channel: { peerId: found.id, guildId: installation.externalWorkspaceId, channelId, kind },
        names: {
          workspaceName: host.organization?.name ?? host.displayName,
          circleName: host.team?.name ?? host.displayName,
        },
        noticeMessageId: Option.fromNullable(found.chatNoticeMessageId),
        webhookId: Option.fromNullable(found.chatSecret?.webhookId),
      })),
    ),
  );
});

type RetiringDiscordPeer = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof loadRetiringDiscordPeer>>
>;

const retireDiscordChannel = Effect.fn("connect.discord.retireChannel")(function* ({
  channel,
  names,
  noticeMessageId,
  webhookId,
}: RetiringDiscordPeer) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  yield* postDiscordDisconnectedNotice({ channel, names, noticeMessageId }).pipe(
    ignoreDiscordFailure("Could not post the final Discord notice"),
  );
  yield* retireOpenChatCallCards({ chatPeerId: channel.peerId });
  yield* Effect.transposeMapOption(webhookId, (id) =>
    discord
      .deleteWebhook({ webhookId: id })
      .pipe(ignoreDiscordFailure("Could not delete the Discord Connect webhook")),
  );
  yield* db.connectChatPeerSecret
    .deleteMany({ where: { peerId: channel.peerId } })
    .pipe(Effect.mapError(dbFailure("Failed to delete the Discord webhook secret")));
});

export const retireDiscordPeerChannel = Effect.fn("connect.discord.retirePeerChannel")(function* (
  peerId: string,
) {
  const discord = yield* DiscordConnect;

  const loaded = yield* loadRetiringDiscordPeer(peerId);

  return yield* Effect.transposeMapOption(loaded, (peer) =>
    retireDiscordChannel(peer).pipe(
      Effect.as({
        installation: peer.installation,
        release: discord
          .leaveGuild(peer.installation.externalWorkspaceId)
          .pipe(ignoreDiscordFailure("Could not leave the Discord server")),
      } satisfies RetiredChatChannel),
    ),
  );
});
