import type { CallStatus } from "@reintersect/database/generatedClient";
import type { CallSource } from "#connect/calls/source";
import type { DiscordChannelContext, DiscordDeliveryContext } from "#connect/discord/types";
import type { ApplyConnection } from "#connect/reintersect/types";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe } from "effect";
import { callDisplayTitle, callJoinUrl } from "#calls/display";
import { loadApplyConnection } from "#connect/apply";
import { captureCallMirrored } from "#connect/calls/followUps";
import { callViewUrl } from "#connect/calls/links";
import { callStatusLine } from "#connect/calls/slackCard";
import { loadCallSource } from "#connect/calls/source";
import {
  botRendering,
  DiscordBotMessageResult,
  updateDiscordBotMessage,
  upsertDiscordBotMessage,
} from "#connect/discord/botMessage";
import { DISCORD_EMBED_TITLE_MAX_CHARS } from "#connect/discord/cards";
import { clipText } from "#connect/discord/names";
import { discordConversation, isForumLikeChannel } from "#connect/discord/threads";
import { isChatConversation } from "#connect/messages/conversations";
import { ensureObject } from "#connect/replicas";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const MS_PER_SECOND = 1000;

const OPEN_CALL_STATUSES: ReadonlyArray<CallStatus> = ["scheduled", "live"];

const discordTimestamp = (at: Date) => `<t:${Math.floor(at.getTime() / MS_PER_SECOND)}:f>`;

export interface RenderDiscordCallCardOptions {
  readonly call: CallSource;
  readonly title: string;
  readonly viewUrl: string;
  readonly joinable: boolean;
}

export const renderDiscordCallCard = ({
  call,
  title,
  viewUrl,
  joinable,
}: RenderDiscordCallCardOptions) => {
  const open = joinable && Array.contains(OPEN_CALL_STATUSES, call.status);

  return botRendering(
    [
      {
        author: { name: m.connect_discord_call_heading() },
        title: clipText(title, DISCORD_EMBED_TITLE_MAX_CHARS),
        description: callStatusLine(call, (_call, at) => discordTimestamp(at)),
      },
    ],
    [
      ...(open
        ? [{ label: m.connect_discord_join_call(), url: callJoinUrl(call.shareToken) }]
        : []),
      { label: m.connect_discord_view_in_full(), url: viewUrl },
    ],
  );
};

const isCallCardPostable = ({ status, scheduledFor, startedAt }: CallSource) =>
  status === "live" ||
  (status === "scheduled" && scheduledFor !== null) ||
  (status === "ended" && startedAt !== null);

export const applyCallToDiscord = Effect.fn("connect.discord.applyCall")(function* (
  context: DiscordDeliveryContext,
) {
  const { delivery, sourcePeer, targetPeer, connection } = context;
  const source = yield* loadCallSource(delivery.sourceRowId);

  if (Option.isNone(source)) return ApplyOutcome.skipped({ reason: "source_missing" });

  const call = source.value;
  const conversation = yield* discordConversation({
    targetPeerId: targetPeer.id,
    rootPostId: call.postId,
    repliesToId: null,
  });
  const inChannel = yield* Effect.if(Option.isNone(conversation), {
    onTrue: () => isChatConversation(call.postId),
    onFalse: () => Effect.succeed(false),
  });

  if (Option.isNone(conversation) && !inChannel) {
    return ApplyOutcome.skipped({ reason: CONNECT_PARENT_NOT_SHARED_CODE });
  }

  const rootObjectId = Option.getOrNull(Option.map(conversation, (found) => found.rootObjectId));
  const object = yield* ensureObject({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    originRowId: call.id,
    kind: "call",
    rootObjectId,
    parentObjectId: rootObjectId,
  });

  if (object.retractedAt !== null) return ApplyOutcome.skipped({ reason: "retracted" });

  const viewUrl = yield* callViewUrl({ connection, sourcePeerId: sourcePeer.id, call });
  const title = yield* callDisplayTitle(call);
  const result = yield* upsertDiscordBotMessage({
    context,
    objectId: object.id,
    conversation,
    rootPostId: call.postId,
    rendering: renderDiscordCallCard({
      call,
      title,
      viewUrl,
      joinable: Array.contains(CONNECT_RECEIVING_PEER_STATUSES, sourcePeer.status),
    }),
    postable: isCallCardPostable(call),
  });

  return yield* DiscordBotMessageResult.$match(result, {
    Posted: () =>
      captureCallMirrored(
        { connection, peerKind: "discord", originCallId: call.id, targetPeerId: targetPeer.id },
        call.status,
      ).pipe(Effect.as(ApplyOutcome.delivered())),
    Updated: () => Effect.succeed(ApplyOutcome.delivered()),
    Skipped: ({ reason }) => Effect.succeed(ApplyOutcome.skipped({ reason })),
  });
});

interface RetireCardOptions {
  readonly connection: ApplyConnection;
  readonly context: DiscordChannelContext;
  readonly card: {
    readonly id: string;
    readonly chatMessageId: string;
    readonly chatThreadId: string | null;
    readonly contentHash: string | null;
    readonly originPeerId: string;
    readonly originCallId: string;
  };
}

const retireCard = Effect.fn("connect.discord.retireCallCard")(function* ({
  connection,
  context,
  card,
}: RetireCardOptions) {
  const source = yield* loadCallSource(card.originCallId);
  const open = Option.filter(source, ({ status }) => Array.contains(OPEN_CALL_STATUSES, status));

  if (Option.isNone(open)) return;

  const call = open.value;
  const viewUrl = yield* callViewUrl({ connection, sourcePeerId: card.originPeerId, call });
  const title = yield* callDisplayTitle(call);

  yield* updateDiscordBotMessage({
    context,
    replicaId: card.id,
    location: { chatMessageId: card.chatMessageId, chatThreadId: card.chatThreadId },
    contentHash: card.contentHash,
    rendering: renderDiscordCallCard({ call, title, viewUrl, joinable: false }),
  });
});

const loadDiscordPeer = Effect.fn("connect.discord.retireCards.loadPeer")(function* (
  discordPeerId: string,
) {
  const db = yield* PrismaService;

  const peer = yield* db.teamConnectionPeer.findUnique({
    where: { id: discordPeerId },
    select: { kind: true, connectionId: true, chatChannelId: true, chatChannelKind: true },
  });

  return pipe(
    Option.fromNullable(peer),
    Option.filter(({ kind }) => kind === "discord"),
    Option.flatMap(({ connectionId, chatChannelId, chatChannelKind }) =>
      Option.map(Option.fromNullable(chatChannelId), (channelId) => ({
        connectionId,
        context: {
          channelId,
          forumLike: isForumLikeChannel(chatChannelKind),
        } satisfies DiscordChannelContext,
      })),
    ),
  );
});

export interface RetireOpenDiscordCallCardsOptions {
  readonly discordPeerId: string;
  readonly originPeerId?: string;
}

export const retireOpenDiscordCallCards = Effect.fn("connect.discord.retireOpenCallCards")(
  function* ({ discordPeerId, originPeerId }: RetireOpenDiscordCallCardsOptions) {
    const db = yield* PrismaService;

    const peer = yield* loadDiscordPeer(discordPeerId);

    if (Option.isNone(peer)) return;

    const replicas = yield* db.connectReplica.findMany({
      where: {
        peerId: discordPeerId,
        state: "live",
        chatMessageId: { not: null },
        object: { kind: "call", originPeerId },
      },
      select: {
        id: true,
        chatMessageId: true,
        chatThreadId: true,
        contentHash: true,
        object: { select: { originPeerId: true, originRowId: true } },
      },
    });
    const cards = Array.filterMap(replicas, ({ chatMessageId, object, ...card }) =>
      Option.map(Option.fromNullable(chatMessageId), (messageId) => ({
        ...card,
        chatMessageId: messageId,
        originPeerId: object.originPeerId,
        originCallId: object.originRowId,
      })),
    );

    yield* Effect.annotateCurrentSpan({ "connect.openCallCards": cards.length });

    if (!Array.isNonEmptyReadonlyArray(cards)) return;

    const connection = yield* loadApplyConnection(peer.value.connectionId);

    yield* Effect.forEach(
      cards,
      (card) =>
        retireCard({ connection, context: peer.value.context, card }).pipe(
          logAndIgnoreFailure({
            label: "Could not retire a Discord call card",
            context: { discordPeerId, replicaId: card.id },
          }),
        ),
      { discard: true },
    );
  },
  (effect, options) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Could not retire the open Discord call cards",
        context: { ...options },
      }),
    ),
);
