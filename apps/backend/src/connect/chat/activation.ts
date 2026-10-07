import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { ChatPeerPlan, ChatPeerRef } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { CONNECT_CHAT_PEER_KINDS, isConnectChatProvider } from "@reintersect/effect/schema";
import { assertNoActiveChatPeer, freezeRoster } from "@reintersect/effect/services/connect";
import { Array, Effect, Option } from "effect";
import { cancelPendingDeliveries } from "#connect/deliveries";
import { DbError } from "#errors/index";

const dbFailure = (message: string) => () => new DbError({ message });

export const assertNoLiveChatPeer = (connectionId: string) =>
  assertNoActiveChatPeer(connectionId).pipe(
    Effect.catchTag("PrismaConnectionError", dbFailure("Failed to load the connection peers")),
  );

export interface PlanChatPeerOptions {
  readonly connectionId: string;
  readonly provider: ConnectChatProvider;
  readonly externalWorkspaceId: string;
  readonly channelId: string;
}

export const planChatPeer = Effect.fn("connect.chat.planPeer")(function* ({
  connectionId,
  provider,
  externalWorkspaceId,
  channelId,
}: PlanChatPeerOptions) {
  const db = yield* PrismaService;

  const paused = yield* db.teamConnectionPeer
    .findMany({
      where: { connectionId, kind: { in: [...CONNECT_CHAT_PEER_KINDS] }, status: "paused" },
      select: {
        id: true,
        kind: true,
        chatChannelId: true,
        chatInstallation: { select: { externalWorkspaceId: true } },
        chatSecret: { select: { webhookId: true } },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the paused chat peers")));

  const resumable = Array.findFirst(
    paused,
    (peer) =>
      peer.kind === provider &&
      peer.chatChannelId === channelId &&
      peer.chatInstallation?.externalWorkspaceId === externalWorkspaceId,
  );
  const resumedId = Option.map(resumable, ({ id }) => id);

  return {
    peerId: Option.getOrElse(resumedId, () => createId()),
    resume: Option.isSome(resumable),
    staleWebhookId: Option.flatMap(resumable, ({ chatSecret }) =>
      Option.fromNullable(chatSecret?.webhookId),
    ),
    replaced: Array.filterMap(paused, ({ id, kind }) =>
      Option.liftPredicate(kind, isConnectChatProvider).pipe(
        Option.filter(() => !Option.contains(resumedId, id)),
        Option.map((chatKind) => ({ id, kind: chatKind })),
      ),
    ),
  } satisfies ChatPeerPlan;
});

export interface RetireReplacedChatPeersOptions {
  readonly replaced: ReadonlyArray<ChatPeerRef>;
  readonly now: Date;
}

export const retireReplacedChatPeers = Effect.fn("connect.chat.retireReplacedPeers")(
  function* ({ replaced, now }: RetireReplacedChatPeersOptions) {
    const db = yield* PrismaService;

    const retired = yield* Effect.forEach(replaced, (peer) =>
      db.teamConnectionPeer
        .updateMany({
          where: { id: peer.id, status: "paused" },
          data: {
            status: "revoked",
            statusReason: "replaced",
            pausedUntil: null,
            disconnectedAt: now,
          },
        })
        .pipe(Effect.map(({ count }) => Option.liftPredicate(peer, () => count > 0))),
    ).pipe(Effect.map(Array.getSomes));

    yield* Effect.forEach(
      retired,
      ({ id }) =>
        Effect.all([
          cancelPendingDeliveries({ peerId: id, now }),
          freezeRoster({ peerId: id, at: now }),
        ]),
      { discard: true },
    );

    return retired;
  },
  Effect.mapError(dbFailure("Failed to retire the replaced chat peers")),
);
