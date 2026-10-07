import type { ConnectChatChannelKind } from "@reintersect/database/generatedClient";
import type { DiscordError } from "@reintersect/effect/errors";
import type { DiscordMessageComponent } from "@reintersect/effect/services";
import type { DiscordNoticeChannel, DiscordNoticeNames } from "./types";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { DiscordApi, DiscordConnect } from "@reintersect/effect/services";
import { escapeDiscordMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, Option, String } from "effect";
import { DbError } from "#errors/index";
import { isForumLikeKind } from "./access";

const { ButtonStyle, ComponentType } = DiscordApi;

const DISCORD_THREAD_NAME_MAX = 100;

const NO_MENTIONS = { users: [] };

const dbFailure = (message: string) => () => new DbError({ message });

export const ignoreDiscordFailure =
  (label: string) =>
  <A, R>(effect: Effect.Effect<A, DiscordError | DbError, R>) =>
    effect.pipe(
      Effect.asVoid,
      Effect.catchTags({
        DiscordRequestError: ({ operation, reason, code }) =>
          Effect.logWarning(label, { operation, reason, code }),
        DiscordNotConfiguredError: ({ credential }) => Effect.logWarning(label, { credential }),
        DbError: (error) => Effect.logWarning(label, { causeTag: error._tag }),
      }),
    );

const escapedNames = ({ workspaceName, circleName }: DiscordNoticeNames) => ({
  workspace: escapeDiscordMarkdown(workspaceName),
  circle: escapeDiscordMarkdown(circleName),
});

const followAlongButton = (readOnlyUrl: string): DiscordMessageComponent => ({
  type: ComponentType.ActionRow,
  components: [
    {
      type: ComponentType.Button,
      style: ButtonStyle.Link,
      label: m.connect_discord_notice_follow_along(),
      url: readOnlyUrl,
    },
  ],
});

interface ConnectedNoticeOptions {
  readonly kind: ConnectChatChannelKind;
  readonly names: DiscordNoticeNames;
  readonly readOnlyUrl: string;
}

export const connectedNotice = ({ kind, names, readOnlyUrl }: ConnectedNoticeOptions) => {
  const values = escapedNames(names);
  const [heading, sharing, commands] = isForumLikeKind(kind)
    ? [
        m.connect_discord_notice_forum_connected(values),
        m.connect_discord_notice_forum_sharing(values),
        m.connect_discord_notice_forum_commands(),
      ]
    : [
        m.connect_discord_notice_channel_connected(values),
        m.connect_discord_notice_channel_sharing(values),
        m.connect_discord_notice_channel_commands(),
      ];

  return {
    content: Array.join([`**${heading}**`, sharing, commands], "\n\n"),
    components: [followAlongButton(readOnlyUrl)],
    allowedMentions: NO_MENTIONS,
  };
};

const forumNoticeTitle = ({ workspaceName }: DiscordNoticeNames) =>
  String.takeLeft(
    m.connect_discord_notice_forum_title({ workspace: workspaceName }),
    DISCORD_THREAD_NAME_MAX,
  );

const loadEarlierNotices = Effect.fn("connect.discord.loadEarlierNotices")(function* ({
  guildId,
  channelId,
}: DiscordNoticeChannel) {
  const db = yield* PrismaService;

  const peers = yield* db.teamConnectionPeer
    .findMany({
      where: {
        kind: "discord",
        chatChannelId: channelId,
        chatNoticeMessageId: { not: null },
        chatInstallation: { provider: "discord", externalWorkspaceId: guildId },
      },
      select: { chatNoticeMessageId: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Discord channel notices")));

  return Array.dedupe(
    Array.filterMap(peers, ({ chatNoticeMessageId }) => Option.fromNullable(chatNoticeMessageId)),
  );
});

const storeNotice = Effect.fn("connect.discord.storeNotice")(function* (
  peerId: string,
  messageId: string,
) {
  const db = yield* PrismaService;

  yield* db.teamConnectionPeer
    .update({
      where: { id: peerId },
      data: { chatNoticeMessageId: messageId },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to store the Discord channel notice")));
});

interface PinNoticeOptions {
  readonly channelId: string;
  readonly messageId: string;
  readonly earlier: ReadonlyArray<string>;
}

const pinNotice = Effect.fn("connect.discord.pinNotice")(function* ({
  channelId,
  messageId,
  earlier,
}: PinNoticeOptions) {
  const discord = yield* DiscordConnect;

  yield* discord
    .pinMessage({ channelId, messageId })
    .pipe(ignoreDiscordFailure("Could not pin the Discord channel notice"));
  yield* Effect.forEach(
    Array.filter(earlier, (stale) => stale !== messageId),
    (stale) =>
      discord
        .unpinMessage({ channelId, messageId: stale })
        .pipe(ignoreDiscordFailure("Could not unpin an earlier Discord channel notice")),
    { discard: true },
  );
});

interface PostChannelMessageOptions {
  readonly channel: DiscordNoticeChannel;
  readonly content: string;
  readonly components: ReadonlyArray<DiscordMessageComponent>;
}

const postPinnedChannelNotice = Effect.fn("connect.discord.postPinnedNotice")(function* ({
  channel,
  content,
  components,
}: PostChannelMessageOptions) {
  const discord = yield* DiscordConnect;

  const earlier = yield* loadEarlierNotices(channel);
  const { id } = yield* discord.createBotMessage({
    channelId: channel.channelId,
    content,
    components,
    allowedMentions: NO_MENTIONS,
  });

  yield* storeNotice(channel.peerId, id);
  yield* pinNotice({ channelId: channel.channelId, messageId: id, earlier });

  return id;
});

export interface PostDiscordConnectedNoticeOptions {
  readonly channel: DiscordNoticeChannel;
  readonly names: DiscordNoticeNames;
  readonly readOnlyUrl: string;
  readonly appliedTags: ReadonlyArray<string>;
}

export const postDiscordConnectedNotice = Effect.fn("connect.discord.postConnectedNotice")(
  function* ({ channel, names, readOnlyUrl, appliedTags }: PostDiscordConnectedNoticeOptions) {
    const discord = yield* DiscordConnect;

    const notice = connectedNotice({ kind: channel.kind, names, readOnlyUrl });

    if (!isForumLikeKind(channel.kind))
      return yield* postPinnedChannelNotice({ channel, ...notice });

    const { messageId } = yield* discord.createForumPost({
      channelId: channel.channelId,
      name: forumNoticeTitle(names),
      message: notice,
      appliedTags,
    });

    yield* storeNotice(channel.peerId, messageId);

    return messageId;
  },
);

export interface PostDiscordDisconnectedNoticeOptions {
  readonly channel: DiscordNoticeChannel;
  readonly names: DiscordNoticeNames;
  readonly noticeMessageId: Option.Option<string>;
}

export const postDiscordDisconnectedNotice = Effect.fn("connect.discord.postDisconnectedNotice")(
  function* ({ channel, names, noticeMessageId }: PostDiscordDisconnectedNoticeOptions) {
    const discord = yield* DiscordConnect;

    const values = escapedNames(names);

    if (!isForumLikeKind(channel.kind)) {
      return yield* postPinnedChannelNotice({
        channel,
        content: m.connect_discord_notice_channel_disconnected(values),
        components: [],
      }).pipe(Effect.asVoid);
    }

    yield* Effect.transposeMapOption(noticeMessageId, (postId) =>
      Effect.all(
        [
          discord.editBotMessage({
            channelId: postId,
            messageId: postId,
            content: m.connect_discord_notice_forum_disconnected(values),
            components: [],
            allowedMentions: NO_MENTIONS,
          }),
          discord.modifyThread({
            threadId: postId,
            name: String.takeLeft(
              m.connect_discord_notice_forum_disconnected_title({ workspace: names.workspaceName }),
              DISCORD_THREAD_NAME_MAX,
            ),
          }),
        ],
        { discard: true },
      ),
    );
  },
);
