import type { ChatConversionNoticeTarget } from "#connect/chat/types";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { CONNECT_CONVERSION_STATUS_REASONS } from "@reintersect/effect/schema";
import { DiscordConnect } from "@reintersect/effect/services";
import { logAndIgnoreFailure, userDisplayName } from "@reintersect/effect/utils";
import { escapeDiscordMarkdown } from "@reintersect/tiptap/server";
import { Effect, Option, pipe, Schema } from "effect";
import { loadConverter } from "#connect/converter";
import { isForumLikeChannel } from "#connect/discord/threads";
import { finalizeDiscordPeerResources } from "#connect/discord/webhook";

const NO_MENTIONS = { users: [] };

class DiscordConversionNoticeSkipped extends Schema.TaggedError<DiscordConversionNoticeSkipped>()(
  "DiscordConversionNoticeSkipped",
  { reason: Schema.Literal("not_converted") },
) {}

const loadNoticeTarget = Effect.fn("connect.discord.conversionNotice.load")(function* ({
  chatPeerId,
  convertedPeerId,
}: ChatConversionNoticeTarget) {
  const db = yield* PrismaService;

  const converted = yield* db.teamConnectionPeer.findFirst({
    where: {
      id: convertedPeerId,
      convertedFromPeer: {
        is: {
          id: chatPeerId,
          kind: "discord",
          status: "disconnected",
          statusReason: CONNECT_CONVERSION_STATUS_REASONS.converted,
        },
      },
    },
    select: {
      displayName: true,
      organizationId: true,
      convertedFromPeer: {
        select: {
          chatChannelId: true,
          chatChannelKind: true,
          chatNoticeMessageId: true,
          chatDefaultTagId: true,
        },
      },
    },
  });

  return yield* pipe(
    Option.fromNullable(converted),
    Option.flatMap(({ convertedFromPeer, displayName, organizationId }) =>
      Option.map(Option.fromNullable(convertedFromPeer?.chatChannelId), (channelId) => ({
        channelId,
        forumLike: isForumLikeChannel(convertedFromPeer?.chatChannelKind ?? null),
        defaultTagId: Option.fromNullable(convertedFromPeer?.chatDefaultTagId),
        connectNoticeId: Option.fromNullable(convertedFromPeer?.chatNoticeMessageId),
        displayName,
        organizationId,
      })),
    ),
    Effect.catchTag(
      "NoSuchElementException",
      () => new DiscordConversionNoticeSkipped({ reason: "not_converted" }),
    ),
  );
});

export const postDiscordConversionNotice = Effect.fn("connect.discord.conversionNotice")(
  function* (target: ChatConversionNoticeTarget) {
    const db = yield* PrismaService;
    const discord = yield* DiscordConnect;

    const notice = yield* loadNoticeTarget(target);
    const converter = yield* loadConverter(notice.organizationId);

    const { channelId, forumLike } = notice;
    const name = Option.match(converter, {
      onNone: () => notice.displayName,
      onSome: ({ user }) => userDisplayName(user, notice.displayName),
    });
    const content = m.connect_discord_conversion_notice({ name: escapeDiscordMarkdown(name) });
    const messageId = yield* Effect.if(forumLike, {
      onTrue: () =>
        discord
          .createForumPost({
            channelId,
            name: m.connect_discord_conversion_notice_title(),
            message: { content, allowedMentions: NO_MENTIONS },
            appliedTags: Option.toArray(notice.defaultTagId),
          })
          .pipe(Effect.map((post) => post.messageId)),
      onFalse: () =>
        discord
          .createBotMessage({ channelId, content, allowedMentions: NO_MENTIONS })
          .pipe(Effect.map(({ id }) => id)),
    });
    const logged = (label: string) => logAndIgnoreFailure({ label, context: { ...target } });

    yield* db.teamConnectionPeer
      .update({
        where: { id: target.chatPeerId },
        data: { chatNoticeMessageId: messageId },
        select: { id: true },
      })
      .pipe(logged("Could not store the Discord conversion notice"));
    yield* discord.pinMessage({ channelId, messageId }).pipe(
      Effect.when(() => !forumLike),
      logged("Could not pin the Discord conversion notice"),
    );
    yield* Effect.transposeMapOption(
      Option.filter(notice.connectNoticeId, () => !forumLike),
      (noticeId) => discord.unpinMessage({ channelId, messageId: noticeId }),
    ).pipe(logged("Could not unpin the Discord connect notice"));
    yield* finalizeDiscordPeerResources({ peerId: target.chatPeerId });
  },
  (effect, target) =>
    effect.pipe(
      Effect.catchTag("DiscordConversionNoticeSkipped", ({ reason }) =>
        Effect.logInfo("Skipped the Discord conversion notice", { reason, ...target }),
      ),
    ),
);
