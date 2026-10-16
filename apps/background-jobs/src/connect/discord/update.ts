import type { DiscordReplyTarget } from "@reintersect/tiptap/server";
import type { DiscordDeliveryContext, DiscordOutgoing } from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { DiscordApi, DiscordConnect } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";
import { isDiscordMessageGone } from "#connect/discord/botMessage";
import { captureDiscordMedia } from "#connect/discord/mediaAnalytics";
import { discordReplyingTo, renderDiscordOutgoing, sendOrStandIn } from "#connect/discord/render";
import { discordMessageThreadId, withUnarchivedThread } from "#connect/discord/threads";
import { DISCORD_WEBHOOK_REPLACED_CODE } from "#connect/discord/types";
import { isFromReplacedWebhook, peerWebhookId, withPeerWebhook } from "#connect/discord/webhook";
import { chatReplica } from "#connect/replicas";
import { ApplyOutcome } from "#connect/types";

const skipped = (reason: string) => ApplyOutcome.skipped({ reason });

interface RenameThreadOptions {
  readonly context: DiscordDeliveryContext;
  readonly threadId: string;
  readonly name: string;
}

const renameOwnThread = Effect.fn("connect.discord.renameThread")(
  function* ({ context, threadId, name }: RenameThreadOptions) {
    const discord = yield* DiscordConnect;

    const thread = yield* discord.channel(threadId);
    const webhookId = yield* peerWebhookId(context.targetPeer.id);
    const owners = [context.botUserId, ...Option.toArray(webhookId)];
    const owned = Option.exists(thread.ownerId, (ownerId) => Array.contains(owners, ownerId));

    yield* discord
      .modifyThread({ threadId, name })
      .pipe(Effect.when(() => owned && !Option.contains(thread.name, name)));
  },
  (effect, { threadId }) =>
    effect.pipe(
      logAndIgnoreFailure({ label: "Could not rename the Discord thread", context: { threadId } }),
    ),
);

export const liveDiscordReplica = Effect.fn("connect.discord.liveReplica")(function* (
  context: DiscordDeliveryContext,
  outgoing: DiscordOutgoing,
) {
  const replica = yield* chatReplica({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    originRowId: outgoing.originRowId,
  });

  return pipe(
    replica,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(({ chatMessageId, ...rest }) =>
      Option.map(Option.fromNullable(chatMessageId), (messageId) => ({ ...rest, messageId })),
    ),
  );
});

type LiveDiscordReplica = Option.Option.Value<
  Effect.Effect.Success<ReturnType<typeof liveDiscordReplica>>
>;

export interface EditDiscordMirrorOptions {
  readonly context: DiscordDeliveryContext;
  readonly outgoing: DiscordOutgoing;
  readonly row: LiveDiscordReplica;
  readonly replyingTo: Option.Option<DiscordReplyTarget>;
}

export const editDiscordMirror = Effect.fn("connect.discord.editMirror")(function* ({
  context,
  outgoing,
  row,
  replyingTo,
}: EditDiscordMirrorOptions) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const rendering = yield* renderDiscordOutgoing({ context, outgoing, replyingTo });

  if (rendering.hash === row.contentHash) return skipped("unchanged");

  const location = { chatMessageId: row.messageId, chatThreadId: row.chatThreadId };
  const threadId = discordMessageThreadId(context, location);
  const edited = yield* withPeerWebhook(context, (webhook) =>
    sendOrStandIn(rendering, ({ content, allowedMentionUserIds, files }) =>
      discord
        .editWebhookMessage({
          webhook,
          messageId: row.messageId,
          threadId: Option.getOrUndefined(threadId),
          content,
          files,
          embeds: [],
          flags: DiscordApi.MessageFlags.SuppressEmbeds,
          attachments: [],
          allowedMentions: { users: allowedMentionUserIds },
        })
        .pipe(withUnarchivedThread(threadId), Effect.as(files.length)),
    ),
  ).pipe(
    Effect.asSome,
    Effect.catchIf(isDiscordMessageGone, () => Effect.succeedNone),
  );

  if (Option.isNone(edited)) {
    const replaced = yield* isFromReplacedWebhook({
      peerId: context.targetPeer.id,
      replicaId: row.id,
      messageId: row.messageId,
    });

    return skipped(replaced ? DISCORD_WEBHOOK_REPLACED_CODE : "remote_missing");
  }

  yield* db.connectReplica.update({
    where: { id: row.id },
    data: { contentHash: rendering.hash },
    select: { id: true },
  });
  yield* captureDiscordMedia({ context, imageCount: edited.value });
  yield* Effect.transposeMapOption(
    Option.all({ threadId: Option.fromNullable(row.chatThreadId), name: rendering.threadName }),
    ({ threadId: thread, name }) => renameOwnThread({ context, threadId: thread, name }),
  );

  return ApplyOutcome.delivered();
});

export const updateOnDiscord = Effect.fn("connect.discord.update")(function* (
  context: DiscordDeliveryContext,
  outgoing: DiscordOutgoing,
) {
  const live = yield* liveDiscordReplica(context, outgoing);

  if (Option.isNone(live)) return skipped("not_mirrored");

  const row = live.value;
  const replyingTo = yield* Effect.transposeMapOption(
    Option.fromNullable(row.object.rootObjectId),
    (rootObjectId) =>
      discordReplyingTo({
        discordPeerId: context.targetPeer.id,
        outgoing,
        rootObjectId,
        before: Option.some(row),
      }),
  ).pipe(Effect.map(Option.flatten));

  return yield* editDiscordMirror({ context, outgoing, row, replyingTo });
});
