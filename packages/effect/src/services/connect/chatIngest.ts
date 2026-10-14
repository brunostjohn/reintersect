import type { ConnectChatEventPayload } from "@reintersect/database";
import type { ConnectChatProvider } from "#schema/connect";
import type { ChatEventRoute } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { CONNECT_RECEIVING_PEER_STATUSES } from "#schema/connect";
import { revokeChatInstallation } from "./chatPeers";
import { wakeConnectDrain } from "./wake";

interface LoadChannelPeersOptions {
  readonly provider: ConnectChatProvider;
  readonly installationIds: ReadonlyArray<string>;
  readonly channelId: string;
}

const loadChannelPeers = Effect.fn("connect.chat.ingest.loadChannelPeers")(function* ({
  provider,
  installationIds,
  channelId,
}: LoadChannelPeersOptions) {
  const db = yield* PrismaService;

  return yield* db.teamConnectionPeer.findMany({
    where: {
      kind: provider,
      chatInstallationId: { in: [...installationIds] },
      chatChannelId: channelId,
      status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
    },
    select: {
      id: true,
      connectionId: true,
      connection: {
        select: {
          peers: {
            where: { kind: "reintersect", status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] } },
            select: { id: true },
          },
        },
      },
    },
  });
});

type ChannelPeer = Effect.Effect.Success<ReturnType<typeof loadChannelPeers>>[number];

interface InsertDeliveriesOptions {
  readonly route: ChatEventRoute;
  readonly chatPeers: ReadonlyArray<ChannelPeer>;
  readonly eventId: string;
}

const insertDeliveries = Effect.fn("connect.chat.ingest.insertDeliveries")(function* ({
  route: { op, objectKind, sourceRowId, sourceRootId },
  chatPeers,
  eventId,
}: InsertDeliveriesOptions) {
  const db = yield* PrismaService;

  const rows = Array.flatMap(chatPeers, ({ id: sourcePeerId, connectionId, connection }) =>
    Array.map(connection.peers, ({ id: targetPeerId }) => ({
      op,
      objectKind,
      sourceRowId,
      sourceRootId,
      connectionId,
      sourcePeerId,
      targetPeerId,
      externalEventId: eventId,
    })),
  );

  yield* db.connectDelivery.createMany({ data: rows });

  return rows.length;
});

export interface IngestChatEventOptions {
  readonly provider: ConnectChatProvider;
  readonly installationIds: Array.NonEmptyReadonlyArray<string>;
  readonly eventId: string;
  readonly channelId: Option.Option<string>;
  readonly route: Option.Option<ChatEventRoute>;
  readonly payload: ConnectChatEventPayload;
  readonly revokeReason: Option.Option<string>;
}

export const ingestChatEvent = Effect.fn("connect.chat.ingest")(function* ({
  provider,
  installationIds,
  eventId,
  channelId,
  route,
  payload,
  revokeReason,
}: IngestChatEventOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({
    "connect.chat.provider": provider,
    "connect.chat.event.id": eventId,
  });

  const stored = yield* db.$transaction(
    Effect.gen(function* () {
      const chatPeers = yield* Effect.transposeMapOption(channelId, (chatChannelId) =>
        loadChannelPeers({ provider, installationIds, channelId: chatChannelId }),
      );
      const connected = Option.exists(chatPeers, Array.isNonEmptyReadonlyArray);

      const { count } = yield* db.connectChatEvent.createMany({
        data: [
          {
            id: eventId,
            provider,
            installationId: Array.headNonEmpty(installationIds),
            payload: connected ? payload : undefined,
          },
        ],
        skipDuplicates: true,
      });

      if (count === 0) return { outcome: "duplicate" as const, queued: 0 };

      const deliveries = yield* Effect.transposeMapOption(
        Option.all({ route, chatPeers }),
        (routed) => insertDeliveries({ ...routed, eventId }),
      );

      yield* Effect.annotateCurrentSpan(
        "connect.chat.deliveries",
        Option.getOrElse(deliveries, () => 0),
      );
      yield* Effect.transposeMapOption(revokeReason, (reason) =>
        Effect.forEach(installationIds, (installationId) =>
          revokeChatInstallation({ installationId, reason }),
        ),
      );

      return { outcome: "accepted" as const, queued: Option.getOrElse(deliveries, () => 0) };
    }),
  );

  yield* Effect.when(Effect.forkDaemon(wakeConnectDrain), () => stored.queued > 0);

  return stored.outcome;
});
