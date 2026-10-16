import type { DiscordInboundBase } from "#connect/discord/event";
import { DiscordApi, DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { optionalDiscordRead } from "#connect/discord/content";
import { chatReplica } from "#connect/replicas";

interface RefreshDiscordMessageOptions {
  readonly base: DiscordInboundBase;
  readonly channelId: string;
  readonly messageId: string;
}

export const refreshDiscordMessage = Effect.fn("connect.discord.refreshMessage")(function* ({
  base,
  channelId,
  messageId,
}: RefreshDiscordMessageOptions) {
  const discord = yield* DiscordConnect;

  const replica = yield* chatReplica({
    sourcePeerId: base.sourcePeer.id,
    targetPeerId: base.targetPeer.id,
    originRowId: messageId,
  });

  if (!Option.exists(replica, ({ state }) => state === "live")) return Option.none();

  const message = yield* optionalDiscordRead({
    operation: "refreshMessage",
    read: discord.message({ channelId, messageId }),
  });

  return Option.map(
    Option.filter(
      message,
      (wire) =>
        wire.id === messageId &&
        wire.channelId === channelId &&
        !wire.author.bot &&
        Option.isNone(wire.webhookId) &&
        Option.isNone(wire.applicationId) &&
        Array.contains([DiscordApi.MessageType.Default, DiscordApi.MessageType.Reply], wire.type),
    ),
    (wire) => ({
      message: { wire, member: Option.none(), createdAt: new Date(wire.timestamp) },
      editedAt: new Date(Option.getOrElse(wire.editedTimestamp, () => wire.timestamp)),
    }),
  );
});
