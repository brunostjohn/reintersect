import type {
  DiscordDeliveryContext,
  DiscordOutgoing,
  DiscordPlacement,
} from "#connect/discord/types";
import { Effect, Either, Option } from "effect";
import { discordReplyingTo } from "#connect/discord/render";
import { discordConversation, ensureDiscordThread } from "#connect/discord/threads";
import { CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

export const DISCORD_TOP_LEVEL: DiscordPlacement = {
  threadId: Option.none(),
  anchorId: Option.none(),
  rootObjectId: null,
  parentObjectId: null,
  replyingTo: Option.none(),
};

export const discordPlacement = Effect.fn("connect.discord.placement")(function* (
  context: DiscordDeliveryContext,
  outgoing: DiscordOutgoing,
) {
  const rootPostId = Option.filter(
    Option.fromNullable(outgoing.rootPostId),
    () => outgoing.kind === "reply",
  );

  if (Option.isNone(rootPostId)) return Either.right<DiscordPlacement>(DISCORD_TOP_LEVEL);

  const targetPeerId = context.targetPeer.id;
  const conversation = yield* discordConversation({
    targetPeerId,
    rootPostId: rootPostId.value,
    repliesToId: outgoing.repliesToId,
  });

  if (Option.isNone(conversation)) {
    return Either.left<string>(CONNECT_PARENT_NOT_SHARED_CODE);
  }

  const { rootObjectId, parentObjectId, anchorId } = conversation.value;
  const replyingTo = yield* discordReplyingTo({
    discordPeerId: targetPeerId,
    outgoing,
    rootObjectId,
    before: Option.none(),
  });
  const threadId = yield* ensureDiscordThread({
    context,
    conversation: conversation.value,
    rootPostId: rootPostId.value,
  });

  return Either.right<DiscordPlacement>({
    threadId: Option.some(threadId),
    anchorId: Option.some(anchorId),
    rootObjectId,
    parentObjectId,
    replyingTo,
  });
});
