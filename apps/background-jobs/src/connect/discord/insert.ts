import type { DiscordOutgoingRendering } from "#connect/discord/render";
import type {
  DiscordDeliveryContext,
  DiscordOutgoing,
  DiscordPostedMessage,
} from "#connect/discord/types";
import type { ApplyConnection } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, DiscordApi, DiscordConnect } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { discordAuthor } from "#connect/discord/names";
import { findWebhookEcho } from "#connect/discord/reconcile";
import { discordReplyingTo, renderDiscordOutgoing } from "#connect/discord/render";
import { discordConversation, ensureDiscordThread } from "#connect/discord/threads";
import { withPeerWebhook } from "#connect/discord/webhook";
import { chatReplica } from "#connect/replicas";
import { prepareMirror } from "#connect/slack/reconcile";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const captureMirrored = Effect.fn("connect.discord.captureMirrored")(function* (
  connection: ApplyConnection,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const creator = yield* Effect.transposeMapOption(
    Option.fromNullable(connection.createdByMemberId),
    (id) =>
      db.member.findUnique({
        where: { id },
        select: { id: true, userId: true, organizationId: true },
      }),
  );

  yield* Effect.transposeMapOption(Option.flatMap(creator, Option.fromNullable), (member) =>
    analytics
      .forSubject({ memberId: member.id, userId: member.userId, orgId: member.organizationId })
      .capture("connect_conversation_mirrored", {
        target_connection_id: connection.id,
        direction: "outbound",
        peer_kind: "discord",
      }),
  );
});

const mirrored = ({ connection }: DiscordDeliveryContext, outgoing: DiscordOutgoing) =>
  captureMirrored(connection).pipe(
    Effect.when(() => outgoing.kind === "post"),
    Effect.as(ApplyOutcome.delivered()),
  );

const recordPosted = Effect.fn("connect.discord.recordPosted")(function* (
  replicaId: string,
  { messageId, anchorId, threadId, hash }: DiscordPostedMessage,
) {
  const db = yield* PrismaService;

  yield* db.connectReplica.update({
    where: { id: replicaId },
    data: {
      chatMessageId: messageId,
      chatAnchorId: anchorId,
      chatThreadId: threadId,
      contentHash: hash,
      state: "live",
    },
    select: { id: true },
  });
});

interface ExecuteOptions {
  readonly context: DiscordDeliveryContext;
  readonly outgoing: DiscordOutgoing;
  readonly rendering: DiscordOutgoingRendering;
  readonly author: { readonly username: string; readonly avatarUrl: string | undefined };
  readonly threadId: Option.Option<string>;
}

const executeAsAuthor = Effect.fn("connect.discord.executeAsAuthor")(function* ({
  context,
  outgoing,
  rendering,
  author,
  threadId,
}: ExecuteOptions) {
  const discord = yield* DiscordConnect;

  const forumPost = context.forumLike && outgoing.kind === "post";

  return yield* withPeerWebhook(context, (webhook) =>
    discord.executeWebhook({
      webhook,
      username: author.username,
      avatarUrl: author.avatarUrl,
      threadId: Option.getOrUndefined(threadId),
      threadName: forumPost ? Option.getOrUndefined(rendering.threadName) : undefined,
      appliedTags: forumPost ? Option.toArray(context.defaultTagId) : undefined,
      content: rendering.content,
      allowedMentions: { users: rendering.allowedMentionUserIds },
      flags: DiscordApi.MessageFlags.SuppressEmbeds,
    }),
  );
});

export const insertToDiscord = Effect.fn("connect.discord.insert")(function* (
  context: DiscordDeliveryContext,
  outgoing: DiscordOutgoing,
) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const existing = yield* chatReplica({
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    originRowId: outgoing.originRowId,
  });

  if (Option.exists(existing, ({ chatMessageId }) => chatMessageId !== null)) {
    return ApplyOutcome.skipped({ reason: "already_applied" });
  }

  const conversation = yield* Effect.transposeMapOption(
    Option.liftPredicate(outgoing, ({ kind }) => kind === "reply"),
    ({ rootPostId, repliesToId }) =>
      discordConversation({ targetPeerId: targetPeer.id, rootPostId, repliesToId }),
  );

  if (Option.exists(conversation, Option.isNone)) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  const thread = Option.flatten(conversation);
  const pending = yield* prepareMirror({
    delivery,
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    outgoing,
    rootObjectId: Option.getOrNull(Option.map(thread, ({ rootObjectId }) => rootObjectId)),
    parentObjectId: Option.getOrNull(Option.map(thread, ({ parentObjectId }) => parentObjectId)),
  });
  const replyingTo = yield* Effect.transposeMapOption(thread, ({ rootObjectId }) =>
    discordReplyingTo({
      discordPeerId: targetPeer.id,
      outgoing,
      rootObjectId,
      before: Option.none(),
    }),
  ).pipe(Effect.map(Option.flatten));
  const rendering = yield* renderDiscordOutgoing({ context, outgoing, replyingTo });
  const author = yield* discordAuthor({ actor: outgoing.author, connection, sourcePeer });
  const threadId = yield* Effect.transposeMapOption(thread, (opened) =>
    ensureDiscordThread({ context, conversation: opened, rootPostId: outgoing.rootPostId }),
  );
  const echo = yield* Effect.transposeMapOption(
    Option.flatMap(existing, () => Option.fromNullable(delivery.attemptStartedAt)),
    (attemptStartedAt) =>
      findWebhookEcho({
        context,
        threadId,
        attemptStartedAt,
        username: author.username,
        content: rendering.content,
      }),
  ).pipe(Effect.map(Option.flatten));
  const posted = yield* Option.match(echo, {
    onSome: ({ id, channelId }) => Effect.succeed({ id, channelId }),
    onNone: () => executeAsAuthor({ context, outgoing, rendering, author, threadId }),
  });

  yield* recordPosted(pending.id, {
    messageId: posted.id,
    anchorId: Option.match(thread, {
      onNone: () => posted.id,
      onSome: ({ anchorId }) => anchorId,
    }),
    threadId: Option.getOrElse(threadId, () => (context.forumLike ? posted.channelId : null)),
    hash: rendering.hash,
  });

  return yield* mirrored(context, outgoing);
});
