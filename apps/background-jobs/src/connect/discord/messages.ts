import type { DiscordDeliveryContext, DiscordOutgoing } from "#connect/discord/types";
import type { ChatMessageLocation, OutgoingChatMessage } from "#connect/messages/types";
import { PrismaService } from "@reintersect/database";
import { DiscordConnect } from "@reintersect/effect/services";
import { Effect, Either, Option } from "effect";
import { isDiscordMessageGone } from "#connect/discord/botMessage";
import { postToDiscord } from "#connect/discord/insert";
import { discordPerson, discordReplyTarget } from "#connect/discord/names";
import { DISCORD_TOP_LEVEL } from "#connect/discord/placement";
import {
  discordMessageThreadId,
  ensureDiscordThread,
  withUnarchivedThread,
} from "#connect/discord/threads";
import { editDiscordMirror, liveDiscordReplica } from "#connect/discord/update";
import { withPeerWebhook } from "#connect/discord/webhook";
import { chatMessageAnchor } from "#connect/messages/location";
import { loadOutgoingMessage } from "#connect/messages/outgoing";
import { ChatMessageAnchor } from "#connect/messages/types";
import { MessageUpdatePlan, planMessageUpdate } from "#connect/messages/updates";
import { chatReplica } from "#connect/replicas";
import { ApplyOutcome, CONNECT_INSERT_DEAD_CODE } from "#connect/types";

const threadRoot = ({ chatAnchorId, chatMessageId }: ChatMessageLocation) =>
  chatAnchorId ?? chatMessageId;

const discordOutgoing = (message: OutgoingChatMessage): DiscordOutgoing => ({
  ...message.outgoing,
  rootAuthor: discordPerson(message.author),
  repliesTo: Option.none(),
});

interface AnchorThreadOptions {
  readonly context: DiscordDeliveryContext;
  readonly anchor: ChatMessageAnchor;
}

const anchorThread = ({ context, anchor }: AnchorThreadOptions) =>
  ChatMessageAnchor.$match(anchor, {
    TopLevel: () => Effect.succeed(Option.none<string>()),
    ReplyTo: ({ location }) => Effect.succeed(discordMessageThreadId(context, location)),
    Conversation: ({ postId, location }) =>
      Effect.map(
        ensureDiscordThread({
          context,
          conversation: {
            anchorId: location.chatMessageId,
            threadId: Option.fromNullable(location.chatThreadId),
          },
          rootPostId: postId,
        }),
        Option.some,
      ),
  });

interface ReplyingToOptions {
  readonly message: OutgoingChatMessage;
  readonly anchor: ChatMessageAnchor;
  readonly discordPeerId: string;
}

const replyingTo = ({ message, anchor, discordPeerId }: ReplyingToOptions) =>
  Option.filter(
    Option.map(message.replyTo, ({ author }) =>
      discordReplyTarget(discordPerson(author), discordPeerId),
    ),
    () => ChatMessageAnchor.$is("ReplyTo")(anchor),
  );

const anchorLocation = (anchor: ChatMessageAnchor) =>
  ChatMessageAnchor.$match(anchor, {
    TopLevel: () => Option.none<ChatMessageLocation>(),
    ReplyTo: ({ location }) => Option.some(location),
    Conversation: ({ location }) => Option.some(location),
  });

const insertMessageToDiscord = Effect.fn("connect.discord.insertMessage")(function* (
  context: DiscordDeliveryContext,
  message: OutgoingChatMessage,
) {
  const outgoing = discordOutgoing(message);
  const existing = yield* chatReplica({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    originRowId: outgoing.originRowId,
  });

  if (Option.exists(existing, ({ chatMessageId }) => chatMessageId !== null)) {
    return ApplyOutcome.skipped({ reason: "already_applied" });
  }

  const anchor = yield* chatMessageAnchor({ chatPeerId: context.targetPeer.id, message });
  const threadId = yield* anchorThread({ context, anchor });

  return yield* postToDiscord({
    context,
    outgoing,
    existing,
    placement: {
      ...DISCORD_TOP_LEVEL,
      threadId,
      anchorId: Option.flatMap(threadId, () => Option.map(anchorLocation(anchor), threadRoot)),
      replyingTo: replyingTo({ message, anchor, discordPeerId: context.targetPeer.id }),
    },
  });
});

interface MoveOnDiscordOptions {
  readonly context: DiscordDeliveryContext;
  readonly message: OutgoingChatMessage;
}

const moveOnDiscord = Effect.fn("connect.discord.moveMessage")(function* ({
  context,
  message,
}: MoveOnDiscordOptions) {
  const db = yield* PrismaService;
  const discord = yield* DiscordConnect;

  const outgoing = discordOutgoing(message);
  const live = yield* liveDiscordReplica(context, outgoing);

  if (Option.isNone(live)) return yield* insertMessageToDiscord(context, message);

  const row = live.value;
  const anchor = yield* chatMessageAnchor({ chatPeerId: context.targetPeer.id, message });
  const current = discordMessageThreadId(context, {
    chatMessageId: row.messageId,
    chatThreadId: row.chatThreadId,
  });
  const desired = yield* anchorThread({ context, anchor });
  const moved = Option.isSome(current) && Option.isSome(desired) && current.value !== desired.value;

  if (!moved) {
    return yield* editDiscordMirror({
      context,
      outgoing,
      row,
      replyingTo: replyingTo({ message, anchor, discordPeerId: context.targetPeer.id }),
    });
  }

  yield* withPeerWebhook(context, (webhook) =>
    discord.deleteWebhookMessage({
      webhook,
      messageId: row.messageId,
      threadId: Option.getOrUndefined(current),
    }),
  ).pipe(
    withUnarchivedThread(current),
    Effect.catchIf(isDiscordMessageGone, () => Effect.void),
  );
  yield* db.connectReplica.update({
    where: { id: row.id },
    data: { chatMessageId: null, chatAnchorId: null, chatThreadId: null, contentHash: null },
    select: { id: true },
  });

  return yield* insertMessageToDiscord(context, message);
});

const editMessageOnDiscord = Effect.fn("connect.discord.editMessage")(function* (
  context: DiscordDeliveryContext,
  message: OutgoingChatMessage,
) {
  const outgoing = discordOutgoing(message);
  const live = yield* liveDiscordReplica(context, outgoing);

  if (Option.isNone(live)) return ApplyOutcome.skipped({ reason: "not_mirrored" });

  const anchor = yield* chatMessageAnchor({ chatPeerId: context.targetPeer.id, message });

  return yield* editDiscordMirror({
    context,
    outgoing,
    row: live.value,
    replyingTo: replyingTo({ message, anchor, discordPeerId: context.targetPeer.id }),
  });
});

const updateMessageOnDiscord = Effect.fn("connect.discord.updateMessage")(function* (
  context: DiscordDeliveryContext,
  message: OutgoingChatMessage,
) {
  const plan = yield* planMessageUpdate({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    message,
  });

  return yield* MessageUpdatePlan.$match(plan, {
    NotMirrored: () => Effect.succeed(ApplyOutcome.skipped({ reason: "not_mirrored" })),
    InsertDead: () => Effect.succeed(ApplyOutcome.skipped({ reason: CONNECT_INSERT_DEAD_CODE })),
    Repost: () => insertMessageToDiscord(context, message),
    Edit: () => editMessageOnDiscord(context, message),
    Refiled: () => moveOnDiscord({ context, message }),
  });
});

export const applyMessageToDiscord = Effect.fn("connect.discord.applyMessage")(function* (
  context: DiscordDeliveryContext,
) {
  const loaded = yield* loadOutgoingMessage(context);

  return yield* Either.match(loaded, {
    onLeft: (reason) => Effect.succeed(ApplyOutcome.skipped({ reason })),
    onRight: (message) =>
      Effect.if(context.delivery.op === "update", {
        onTrue: () => updateMessageOnDiscord(context, message),
        onFalse: () => insertMessageToDiscord(context, message),
      }),
  });
});
