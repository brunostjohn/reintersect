import type { DiscordOutgoingRendering } from "#connect/discord/render";
import type {
  DiscordDeliveryContext,
  DiscordOutgoing,
  DiscordPlacement,
  DiscordPostedMessage,
} from "#connect/discord/types";
import type { ApplyConnection } from "#connect/reintersect/types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, DiscordApi, DiscordConnect } from "@reintersect/effect/services";
import { Effect, Either, Option } from "effect";
import { captureDiscordMedia } from "#connect/discord/mediaAnalytics";
import { discordAuthor } from "#connect/discord/names";
import { discordPlacement } from "#connect/discord/placement";
import { findWebhookEcho } from "#connect/discord/reconcile";
import { renderDiscordOutgoing, sendOrStandIn } from "#connect/discord/render";
import { withPeerWebhook } from "#connect/discord/webhook";
import { chatReplica } from "#connect/replicas";
import { prepareMirror } from "#connect/slack/reconcile";
import { ApplyOutcome } from "#connect/types";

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
    sendOrStandIn(rendering, ({ content, allowedMentionUserIds, files }) =>
      discord
        .executeWebhook({
          webhook,
          username: author.username,
          avatarUrl: author.avatarUrl,
          threadId: Option.getOrUndefined(threadId),
          threadName: forumPost ? Option.getOrUndefined(rendering.threadName) : undefined,
          appliedTags: forumPost ? Option.toArray(context.defaultTagId) : undefined,
          content,
          files,
          embeds: [],
          allowedMentions: { users: allowedMentionUserIds },
          flags: DiscordApi.MessageFlags.SuppressEmbeds,
        })
        .pipe(Effect.map((posted) => ({ ...posted, imageCount: files.length }))),
    ),
  );
});

export interface PostToDiscordOptions {
  readonly context: DiscordDeliveryContext;
  readonly outgoing: DiscordOutgoing;
  readonly placement: DiscordPlacement;
  readonly existing: Option.Option<{ readonly id: string }>;
}

export const postToDiscord = Effect.fn("connect.discord.post")(function* ({
  context,
  outgoing,
  placement,
  existing,
}: PostToDiscordOptions) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const { threadId, anchorId, rootObjectId, parentObjectId, replyingTo } = placement;
  const pending = yield* prepareMirror({
    delivery,
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    outgoing,
    rootObjectId,
    parentObjectId,
  });
  const rendering = yield* renderDiscordOutgoing({ context, outgoing, replyingTo });
  const author = yield* discordAuthor({ actor: outgoing.author, connection, sourcePeer });
  const echoSince = Option.flatMap(existing, () =>
    Option.orElse(Option.fromNullable(delivery.attemptStartedAt), () =>
      Option.liftPredicate(delivery.createdAt, () => delivery.op === "update"),
    ),
  );
  const echo = yield* Effect.transposeMapOption(echoSince, (attemptStartedAt) =>
    findWebhookEcho({
      context,
      threadId,
      attemptStartedAt,
      username: author.username,
      renderings: [rendering, rendering.standIn],
    }),
  ).pipe(Effect.map(Option.flatten));
  const posted = yield* Option.match(echo, {
    onSome: ({ id, channelId, attachments }) =>
      Effect.succeed({
        id,
        channelId,
        imageCount: attachments.length,
      }),
    onNone: () => executeAsAuthor({ context, outgoing, rendering, author, threadId }),
  });

  yield* recordPosted(pending.id, {
    messageId: posted.id,
    anchorId: Option.getOrElse(anchorId, () => posted.id),
    threadId: Option.getOrElse(threadId, () => (context.forumLike ? posted.channelId : null)),
    hash: rendering.hash,
  });
  yield* captureDiscordMedia({ context, imageCount: posted.imageCount });

  return yield* mirrored(context, outgoing);
});

export const insertToDiscord = Effect.fn("connect.discord.insert")(function* (
  context: DiscordDeliveryContext,
  outgoing: DiscordOutgoing,
) {
  const { sourcePeer, targetPeer } = context;
  const existing = yield* chatReplica({
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    originRowId: outgoing.originRowId,
  });

  if (Option.exists(existing, ({ chatMessageId }) => chatMessageId !== null)) {
    return ApplyOutcome.skipped({ reason: "already_applied" });
  }

  const placement = yield* discordPlacement(context, outgoing);

  return yield* Either.match(placement, {
    onLeft: (reason) => Effect.succeed(ApplyOutcome.skipped({ reason })),
    onRight: (resolved) => postToDiscord({ context, outgoing, placement: resolved, existing }),
  });
});
