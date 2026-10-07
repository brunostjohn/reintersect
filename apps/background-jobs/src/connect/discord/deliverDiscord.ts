import type { DiscordDeliveryContext, DiscordOutgoing } from "#connect/discord/types";
import type { ApplyDeliveryOptions } from "#connect/types";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Either, identity, Match, Option, pipe } from "effect";
import { loadApplyConnection } from "#connect/apply";
import { isDiscordMessageGone } from "#connect/discord/botMessage";
import { applyCallSummaryToDiscord } from "#connect/discord/callSummary";
import { applyCallToDiscord } from "#connect/discord/calls";
import { insertToDiscord } from "#connect/discord/insert";
import { loadDiscordOutgoing } from "#connect/discord/outgoing";
import { discordReplyingTo, renderDiscordOutgoing } from "#connect/discord/render";
import { applyResolutionToDiscord } from "#connect/discord/resolution";
import {
  discordMessageChannelId,
  discordMessageThreadId,
  isForumLikeChannel,
  withUnarchivedThread,
} from "#connect/discord/threads";
import { DISCORD_WEBHOOK_REPLACED_CODE } from "#connect/discord/types";
import { isFromReplacedWebhook, peerWebhookId, withPeerWebhook } from "#connect/discord/webhook";
import { applyReactionToDiscord } from "#connect/reactions/discord";
import { chatReplica, findObject, mirroredChatMessages } from "#connect/replicas";
import { ApplyOutcome, ConnectApplyPeerTerminalError } from "#connect/types";

const WEBHOOK_MESSAGE_KINDS: ReadonlyArray<string> = ["post", "reply"];

const skipped = (reason: string) => ApplyOutcome.skipped({ reason });

const required = <A>(value: A | null | undefined, code: string) =>
  Option.match(Option.fromNullable(value), {
    onNone: () => Effect.fail(new ConnectApplyPeerTerminalError({ code })),
    onSome: Effect.succeed,
  });

const loadContext = Effect.fn("connect.discord.loadContext")(function* (
  options: ApplyDeliveryOptions,
) {
  const db = yield* PrismaService;

  const { targetPeer } = options;
  const channelId = yield* required(targetPeer.chatChannelId, "channel_missing");
  const installationId = yield* required(targetPeer.chatInstallationId, "installation_missing");
  const connection = yield* loadApplyConnection(options.delivery.connectionId);
  const installation = yield* db.connectChatInstallation
    .findUnique({
      where: { id: installationId },
      select: { externalWorkspaceId: true, botUserId: true },
    })
    .pipe(Effect.flatMap((row) => required(row, "installation_missing")));

  return {
    ...options,
    connection,
    installationId,
    guildId: installation.externalWorkspaceId,
    botUserId: installation.botUserId,
    channelId,
    forumLike: isForumLikeChannel(targetPeer.chatChannelKind),
    defaultTagId: Option.fromNullable(targetPeer.chatDefaultTagId),
  } satisfies DiscordDeliveryContext;
});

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

const update = Effect.fn("connect.discord.update")(function* (
  context: DiscordDeliveryContext,
  outgoing: DiscordOutgoing,
) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const replica = yield* chatReplica({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    originRowId: outgoing.originRowId,
  });
  const live = pipe(
    replica,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(({ chatMessageId, ...rest }) =>
      Option.map(Option.fromNullable(chatMessageId), (messageId) => ({ ...rest, messageId })),
    ),
  );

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
  const rendering = yield* renderDiscordOutgoing({ context, outgoing, replyingTo });

  if (rendering.hash === row.contentHash) return skipped("unchanged");

  const location = { chatMessageId: row.messageId, chatThreadId: row.chatThreadId };
  const threadId = discordMessageThreadId(context, location);
  const edited = yield* withPeerWebhook(context, (webhook) =>
    discord
      .editWebhookMessage({
        webhook,
        messageId: row.messageId,
        threadId: Option.getOrUndefined(threadId),
        content: rendering.content,
        allowedMentions: { users: rendering.allowedMentionUserIds },
      })
      .pipe(withUnarchivedThread(threadId)),
  ).pipe(
    Effect.as(true),
    Effect.catchIf(isDiscordMessageGone, () => Effect.succeed(false)),
  );

  if (!edited) {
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
  yield* Effect.transposeMapOption(
    Option.all({ threadId: Option.fromNullable(row.chatThreadId), name: rendering.threadName }),
    ({ threadId: thread, name }) => renameOwnThread({ context, threadId: thread, name }),
  );

  return ApplyOutcome.delivered();
});

const retract = Effect.fn("connect.discord.retract")(function* (context: DiscordDeliveryContext) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const { delivery, sourcePeer, targetPeer } = context;
  const object = yield* findObject({
    originPeerId: sourcePeer.id,
    originRowId: delivery.sourceRowId,
  });

  if (Option.isNone(object)) return skipped("not_mirrored");

  const { id, rootObjectId } = object.value;
  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db.connectObject.updateMany({
    where: { id, retractedAt: null },
    data: { retractedAt: now },
  });

  const messages = yield* mirroredChatMessages({
    objectId: id,
    rootObjectId,
    targetPeerId: targetPeer.id,
  });

  if (!Array.isNonEmptyReadonlyArray(messages)) return skipped("already_removed");

  const removed = yield* Effect.forEach(messages, ({ replicaId, kind, location }) => {
    const threadId = discordMessageThreadId(context, location);
    const messageId = location.chatMessageId;
    const webhookMessage = Array.contains(WEBHOOK_MESSAGE_KINDS, kind);
    const stillShown = Effect.if(webhookMessage, {
      onTrue: () => isFromReplacedWebhook({ peerId: targetPeer.id, replicaId, messageId }),
      onFalse: () => Effect.succeed(false),
    });

    return Effect.if(webhookMessage, {
      onTrue: () =>
        withPeerWebhook(context, (webhook) =>
          discord.deleteWebhookMessage({
            webhook,
            messageId,
            threadId: Option.getOrUndefined(threadId),
          }),
        ),
      onFalse: () =>
        discord.deleteBotMessage({
          channelId: discordMessageChannelId(context, location),
          messageId,
        }),
    }).pipe(
      withUnarchivedThread(threadId),
      Effect.as(true),
      Effect.catchIf(isDiscordMessageGone, () => Effect.map(stillShown, (shown) => !shown)),
      Effect.tap((retracted) =>
        db.connectReplica
          .update({ where: { id: replicaId }, data: { state: "retracted" }, select: { id: true } })
          .pipe(Effect.when(() => retracted)),
      ),
    );
  });

  return Array.every(removed, identity)
    ? ApplyOutcome.delivered()
    : skipped(DISCORD_WEBHOOK_REPLACED_CODE);
});

const send = (context: DiscordDeliveryContext) =>
  loadDiscordOutgoing(context).pipe(
    Effect.flatMap((decided) =>
      Either.match(decided, {
        onLeft: (reason) => Effect.succeed(skipped(reason)),
        onRight: (outgoing) =>
          Effect.if(context.delivery.op === "update", {
            onTrue: () => update(context, outgoing),
            onFalse: () => insertToDiscord(context, outgoing),
          }),
      }),
    ),
  );

export const applyDiscordDelivery = Effect.fn("connect.discord.apply")(function* (
  options: ApplyDeliveryOptions,
) {
  const context = yield* loadContext(options);

  return yield* Match.value({ op: options.delivery.op, kind: options.delivery.objectKind }).pipe(
    Match.when({ kind: "decision" }, () => applyResolutionToDiscord(context)),
    Match.when({ op: "backfill" }, () => Effect.succeed(skipped("backfill_stays_local"))),
    Match.when({ kind: "reaction" }, () => applyReactionToDiscord(context)),
    Match.when({ kind: "callSummary" }, () => applyCallSummaryToDiscord(context)),
    Match.when({ op: "delete" }, () => retract(context)),
    Match.when({ kind: "call" }, () => applyCallToDiscord(context)),
    Match.orElse(() => send(context)),
  );
});
