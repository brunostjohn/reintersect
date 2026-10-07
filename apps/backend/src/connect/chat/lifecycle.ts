import type { ConnectActingSide } from "#connect/types";
import type { ChatPeerRef } from "./types";
import { PrismaService } from "@reintersect/database";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { revokeChatInstallation } from "@reintersect/effect/services/connect";
import { Array, Effect, Match, Option } from "effect";
import { retireDiscordPeerChannel } from "#connect/discord/lifecycle";
import { retireSlackPeerChannel } from "#connect/slackLifecycle";
import { DbError } from "#errors/index";

const dbFailure = (message: string) => () => new DbError({ message });

const retireChatChannel = ({ id, kind }: ChatPeerRef) =>
  Match.value(kind).pipe(
    Match.when("slack", () => retireSlackPeerChannel(id)),
    Match.when("discord", () => retireDiscordPeerChannel(id)),
    Match.exhaustive,
  );

export const retireReplacedChatPeer = (peer: ChatPeerRef) =>
  retireChatChannel(peer).pipe(
    Effect.asVoid,
    Effect.catchTag("DbError", (error) =>
      Effect.logError("Could not retire the replaced chat channel", error),
    ),
    Effect.withSpan("connect.chat.retireReplacedPeer"),
  );

export interface FinalizeChatPeerDisconnectOptions {
  readonly peer: ChatPeerRef;
  readonly by: ConnectActingSide;
}

export const finalizeChatPeerDisconnect = Effect.fn("connect.chat.finalizeDisconnect")(
  function* ({ peer, by }: FinalizeChatPeerDisconnectOptions) {
    const db = yield* PrismaService;

    const retired = yield* retireChatChannel(peer);

    if (Option.isNone(retired)) return;

    const { installation, release } = retired.value;
    const others = yield* db.teamConnectionPeer
      .findMany({
        where: {
          id: { not: peer.id },
          status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
          chatInstallation: {
            provider: peer.kind,
            externalWorkspaceId: installation.externalWorkspaceId,
            appId: installation.appId,
          },
        },
        select: { chatInstallationId: true },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the chat peers")));

    const sharesInstallation = Array.some(
      others,
      ({ chatInstallationId }) => chatInstallationId === installation.id,
    );

    if (sharesInstallation) return;

    yield* release.pipe(Effect.when(() => Array.isEmptyArray(others)));
    yield* revokeChatInstallation({
      installationId: installation.id,
      reason: `disconnected_by_${by}`,
    }).pipe(Effect.mapError(dbFailure("Failed to revoke the chat installation")));
  },
  Effect.catchTag("DbError", (error) =>
    Effect.logError("Could not finish the chat disconnect", error),
  ),
);
