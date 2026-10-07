import type { DiscordNoticeChannel, DiscordNoticeNames } from "./types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { isForumLikeKind } from "./access";
import { connectedNotice, ignoreDiscordFailure, postDiscordConnectedNotice } from "./notices";

const UNKNOWN_MESSAGE = 10_008;

const dbFailure = (message: string) => () => new DbError({ message });

interface RefreshNoticeOptions {
  readonly channel: DiscordNoticeChannel;
  readonly names: DiscordNoticeNames;
  readonly readOnlyUrl: string;
  readonly noticeMessageId: string;
  readonly appliedTags: ReadonlyArray<string>;
}

const refreshNotice = Effect.fn("connect.discord.refreshNotice")(function* ({
  channel,
  names,
  readOnlyUrl,
  noticeMessageId,
  appliedTags,
}: RefreshNoticeOptions) {
  const discord = yield* DiscordConnect;

  const forumLike = isForumLikeKind(channel.kind);

  yield* discord
    .editBotMessage({
      channelId: forumLike ? noticeMessageId : channel.channelId,
      messageId: noticeMessageId,
      ...connectedNotice({ kind: channel.kind, names, readOnlyUrl }),
    })
    .pipe(
      Effect.andThen(
        discord
          .pinMessage({ channelId: channel.channelId, messageId: noticeMessageId })
          .pipe(Effect.unless(() => forumLike)),
      ),
      Effect.catchTag("DiscordRequestError", (error) =>
        error.code === UNKNOWN_MESSAGE
          ? postDiscordConnectedNotice({ channel, names, readOnlyUrl, appliedTags })
          : Effect.fail(error),
      ),
      ignoreDiscordFailure("Could not refresh the Discord connect notice"),
    );
});

export interface RefreshDiscordConnectNoticesOptions {
  readonly connectionId: string;
  readonly readOnlyUrl: string;
}

export const refreshDiscordConnectNotices = Effect.fn("connect.discord.refreshNotices")(
  function* ({ connectionId, readOnlyUrl }: RefreshDiscordConnectNoticesOptions) {
    const db = yield* PrismaService;

    const host = yield* db.teamConnectionPeer
      .findFirst({
        where: { connectionId, role: "host" },
        select: {
          displayName: true,
          team: { select: { name: true } },
          organization: { select: { name: true } },
        },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the connection host")));

    if (host === null) return;

    const peers = yield* db.teamConnectionPeer
      .findMany({
        where: {
          connectionId,
          kind: "discord",
          status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
          chatNoticeMessageId: { not: null },
        },
        select: {
          id: true,
          chatChannelId: true,
          chatChannelKind: true,
          chatNoticeMessageId: true,
          chatDefaultTagId: true,
          chatInstallation: { select: { externalWorkspaceId: true } },
        },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the connected Discord channels")));
    const names = {
      workspaceName: host.organization?.name ?? host.displayName,
      circleName: host.team?.name ?? host.displayName,
    };

    yield* Effect.forEach(
      Array.filterMap(peers, (peer) =>
        Option.all({
          channelId: Option.fromNullable(peer.chatChannelId),
          kind: Option.fromNullable(peer.chatChannelKind),
          noticeMessageId: Option.fromNullable(peer.chatNoticeMessageId),
          installation: Option.fromNullable(peer.chatInstallation),
        }).pipe(
          Option.map(({ channelId, kind, noticeMessageId, installation }) => ({
            channel: {
              peerId: peer.id,
              guildId: installation.externalWorkspaceId,
              channelId,
              kind,
            },
            noticeMessageId,
            appliedTags: Array.fromNullable(peer.chatDefaultTagId),
          })),
        ),
      ),
      ({ channel, noticeMessageId, appliedTags }) =>
        refreshNotice({ channel, names, readOnlyUrl, noticeMessageId, appliedTags }),
      { discard: true },
    );
  },
  Effect.catchTag("DbError", (error) =>
    Effect.logWarning("Could not refresh the Discord connect notices", error),
  ),
);
