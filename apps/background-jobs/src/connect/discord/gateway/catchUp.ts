import type { DiscordGatewayDispatch, DiscordMessage } from "@reintersect/effect/services";
import type { DiscordConnectedPeer, DiscordSelf } from "#connect/discord/gateway/types";
import { PrismaService } from "@reintersect/database";
import { msToSnowflake, SNOWFLAKE_ORDER } from "@reintersect/discord-export";
import {
  DISCORD_CATCH_UP_MARKER,
  DiscordApi,
  DiscordConnect,
  discordMessageWire,
  discordThreadWire,
} from "@reintersect/effect/services";
import { Array, Chunk, Clock, Duration, Effect, Option, Order, Stream } from "effect";
import { handleDiscordDispatch } from "#connect/discord/gateway/dispatch";
import { DiscordConnectedPeers } from "#connect/discord/gateway/peers";

export const DISCORD_CATCH_UP_PAGE_SIZE = 100;

export const DISCORD_CATCH_UP_MAX_MESSAGES = 1000;

export const DISCORD_CATCH_UP_RECHECK_WINDOW = Duration.hours(48);

export const DISCORD_CATCH_UP_RECHECK_LIMIT = 200;

const RECHECK_CONCURRENCY = 2;

const UNKNOWN_MESSAGE = 10_008;

const FORUM_KINDS: ReadonlyArray<string> = ["forum", "media"];

const { GatewayDispatchEvents: Events } = DiscordApi;

interface CatchUpPeerOptions {
  readonly peer: DiscordConnectedPeer;
  readonly self: DiscordSelf;
}

interface Ordered {
  readonly id: string;
  readonly rank: number;
  readonly dispatch: DiscordGatewayDispatch;
}

interface MirroredMessage {
  readonly messageId: string;
  readonly channelId: string;
}

interface MirroredReplica {
  readonly chatMessageId: string;
  readonly chatThreadId: string | null;
}

const BY_ID_THEN_RANK = Order.combine(
  Order.mapInput(SNOWFLAKE_ORDER, ({ id }: Ordered) => id),
  Order.mapInput(Order.number, ({ rank }: Ordered) => rank),
);

const synthetic = (t: string, d: unknown): DiscordGatewayDispatch => ({ t, s: 0, d });

const isForum = ({ channelKind }: DiscordConnectedPeer) =>
  Option.exists(channelKind, (kind) => Array.contains(FORUM_KINDS, kind));

const isAfter = (id: string, after: string) => SNOWFLAKE_ORDER(id, after) > 0;

const nextCursor = (page: ReadonlyArray<DiscordMessage>) =>
  Option.map(
    Option.filter(
      Option.liftPredicate(page, Array.isNonEmptyReadonlyArray),
      (full) => full.length === DISCORD_CATCH_UP_PAGE_SIZE,
    ),
    (full) =>
      Array.max(
        Array.map(full, ({ id }) => id),
        SNOWFLAKE_ORDER,
      ),
  );

const mirroredLocation = (
  peer: DiscordConnectedPeer,
  { chatMessageId, chatThreadId }: MirroredReplica,
): MirroredMessage => {
  if (chatThreadId === null) return { messageId: chatMessageId, channelId: peer.channelId };

  if (chatThreadId !== chatMessageId) return { messageId: chatMessageId, channelId: chatThreadId };

  return { messageId: chatMessageId, channelId: isForum(peer) ? chatThreadId : peer.channelId };
};

const messagesAfter = Effect.fn("connect.discord.gateway.catchUp.page")(function* (
  channelId: string,
  after: string,
) {
  const discord = yield* DiscordConnect;

  return yield* Stream.paginateChunkEffect(after, (cursor) =>
    Effect.map(
      discord.messages({ channelId, after: cursor, limit: DISCORD_CATCH_UP_PAGE_SIZE }),
      (page) => [Chunk.fromIterable(page), nextCursor(page)] as const,
    ),
  ).pipe(Stream.take(DISCORD_CATCH_UP_MAX_MESSAGES), Stream.runCollect, Effect.map(Chunk.toArray));
});

const missedCreates = Effect.fn("connect.discord.gateway.catchUp.creates")(function* (
  peer: DiscordConnectedPeer,
) {
  const discord = yield* DiscordConnect;

  const after = Option.getOrElse(peer.cursorMessageId, () =>
    msToSnowflake(peer.connectedAt.getTime()),
  );
  const forum = isForum(peer);
  const threads = Array.filter(
    yield* discord.guildActiveThreads(peer.guildId),
    ({ parentId, lastMessageId }) =>
      Option.contains(parentId, peer.channelId) &&
      Option.exists(lastMessageId, (last) => isAfter(last, after)),
  );
  const threadIds = Array.map(threads, ({ id }) => id);
  const pages = yield* Effect.forEach(forum ? threadIds : [peer.channelId, ...threadIds], (id) =>
    messagesAfter(id, after).pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Discord catch-up could not page a channel", {
          peerId: peer.peerId,
          channelId: id,
          error,
        }).pipe(Effect.as<ReadonlyArray<DiscordMessage>>([])),
      ),
    ),
  );
  const created = yield* Effect.forEach(
    Array.filter(threads, ({ id }) => isAfter(id, after)),
    (thread) =>
      Effect.map(discordThreadWire(thread, { guildId: peer.guildId }), (wire) => ({
        id: thread.id,
        rank: forum ? 0 : 1,
        dispatch: synthetic(Events.ThreadCreate, wire),
      })),
  );
  const posted = yield* Effect.forEach(Array.flatten(pages), (message) =>
    Effect.map(discordMessageWire(message, { guildId: peer.guildId }), (wire) => ({
      id: message.id,
      rank: forum ? 1 : 0,
      dispatch: synthetic(Events.MessageCreate, wire),
    })),
  );

  return Array.map(
    Array.sort([...created, ...posted], BY_ID_THEN_RANK),
    ({ dispatch }) => dispatch,
  );
});

const recheckMirrored = Effect.fn("connect.discord.gateway.catchUp.recheck")(function* (
  peer: DiscordConnectedPeer,
  { messageId, channelId }: MirroredMessage,
) {
  const discord = yield* DiscordConnect;

  const found = yield* discord.message({ channelId, messageId }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("DiscordRequestError", (error) =>
      Effect.if(error.code === UNKNOWN_MESSAGE, {
        onTrue: () => Effect.succeed(Option.none<DiscordMessage>()),
        onFalse: () => Effect.fail(error),
      }),
    ),
  );

  return yield* Option.match(found, {
    onNone: () =>
      Effect.succeed(
        Option.some(
          synthetic(Events.MessageDelete, {
            id: messageId,
            channel_id: channelId,
            guild_id: peer.guildId,
            [DISCORD_CATCH_UP_MARKER]: true,
          }),
        ),
      ),
    onSome: (message) =>
      Effect.transposeMapOption(message.editedTimestamp, () =>
        Effect.map(discordMessageWire(message, { guildId: peer.guildId }), (wire) =>
          synthetic(Events.MessageUpdate, wire),
        ),
      ),
  });
});

const mirroredChanges = Effect.fn("connect.discord.gateway.catchUp.changes")(function* (
  peer: DiscordConnectedPeer,
) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const replicas = yield* db.connectReplica.findMany({
    where: {
      peerId: peer.peerId,
      state: "live",
      chatMessageId: { not: null },
      createdAt: { gte: new Date(now - Duration.toMillis(DISCORD_CATCH_UP_RECHECK_WINDOW)) },
      object: { originPeerId: peer.peerId, retractedAt: null },
    },
    select: { chatMessageId: true, chatThreadId: true },
    orderBy: { createdAt: "desc" },
    take: DISCORD_CATCH_UP_RECHECK_LIMIT,
  });
  const mirrored = Array.filterMap(replicas, ({ chatMessageId, chatThreadId }) =>
    Option.map(Option.fromNullable(chatMessageId), (id) =>
      mirroredLocation(peer, { chatMessageId: id, chatThreadId }),
    ),
  );
  const changes = yield* Effect.forEach(
    mirrored,
    (message) =>
      recheckMirrored(peer, message).pipe(
        Effect.catchAll((error) =>
          Effect.logWarning("Discord catch-up could not recheck a mirrored message", {
            peerId: peer.peerId,
            messageId: message.messageId,
            error,
          }).pipe(Effect.as(Option.none<DiscordGatewayDispatch>())),
        ),
      ),
    { concurrency: RECHECK_CONCURRENCY },
  );

  return Array.getSomes(changes);
});

const feed = (dispatches: ReadonlyArray<DiscordGatewayDispatch>, self: DiscordSelf) =>
  Effect.forEach(dispatches, (dispatch) => handleDiscordDispatch({ dispatch, self }), {
    discard: true,
  });

const catchUpPeer = Effect.fn("connect.discord.gateway.catchUp.peer")(function* ({
  peer,
  self,
}: CatchUpPeerOptions) {
  yield* Effect.annotateCurrentSpan("connect.peer.id", peer.peerId);

  const creates = yield* missedCreates(peer);

  yield* feed(creates, self);

  const changes = yield* mirroredChanges(peer);

  yield* feed(changes, self);
  yield* Effect.logInfo("Caught up a Discord peer", {
    peerId: peer.peerId,
    creates: creates.length,
    changes: changes.length,
  });
});

export const runDiscordCatchUp = Effect.fn("connect.discord.gateway.catchUp")(
  function* (self: DiscordSelf) {
    const peers = yield* DiscordConnectedPeers;

    const connected = yield* peers.refresh;

    yield* Effect.annotateCurrentSpan("connect.discord.peers", connected.length);
    yield* Effect.forEach(
      connected,
      (peer) =>
        catchUpPeer({ peer, self }).pipe(
          Effect.catchAll((error) =>
            Effect.logWarning("Discord catch-up failed for a peer", {
              peerId: peer.peerId,
              error,
            }),
          ),
        ),
      { discard: true },
    );
  },
  (effect) =>
    Effect.catchAll(effect, (error) =>
      Effect.logWarning("Discord catch-up could not load the connected peers", { error }),
    ),
);
