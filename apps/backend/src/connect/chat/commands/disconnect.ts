import type { ChatChannelConnection } from "./types";
import { Effect } from "effect";
import { markPeerDisconnected } from "#connect/peers";
import { ChatCommandReply } from "./types";

export interface DisconnectChatChannelOptions<E, R> {
  readonly channel: ChatChannelConnection;
  readonly allowed: Effect.Effect<boolean, E, R>;
}

export const disconnectChatChannel = Effect.fn("connect.chat.disconnect")(function* <E, R>({
  channel,
  allowed,
}: DisconnectChatChannelOptions<E, R>) {
  yield* Effect.annotateCurrentSpan({
    "connect.chat.provider": channel.provider,
    "connect.peer_id": channel.peerId,
  });

  if (channel.state === "ended") {
    return { reply: ChatCommandReply.Disconnected({ channel }), disconnected: false };
  }

  const permitted = yield* allowed;

  if (!permitted) {
    return {
      reply: ChatCommandReply.DisconnectRefused({
        installerExternalUserId: channel.installation.installedByExternalUserId,
      }),
      disconnected: false,
    };
  }

  const disconnected = yield* markPeerDisconnected({ peerId: channel.peerId, by: "peer" });

  return { reply: ChatCommandReply.Disconnected({ channel }), disconnected };
});
