import type { DiscordDeliveryContext } from "#connect/discord/types";
import { DiscordRequestError } from "@reintersect/effect/errors";
import { DiscordConnect } from "@reintersect/effect/services";
import { Array, Effect, Either, HashSet, Option, pipe } from "effect";
import { findDiscordMessageReplica, postedLocation } from "#connect/discord/botMessage";
import { discordReactionEmoji, wantedDiscordBotReactions } from "#connect/discord/reactions";
import {
  discordMessageChannelId,
  discordMessageThreadId,
  withUnarchivedThread,
} from "#connect/discord/threads";
import { registeredReactionItem, registerReaction } from "#connect/reactions/objects";
import { loadSourceReaction } from "#connect/reactions/source";
import { ReactionItem } from "#connect/reactions/types";
import { mapToTarget } from "#connect/replicas";
import { ApplyOutcome, CONNECT_PARENT_NOT_SHARED_CODE } from "#connect/types";

const REACTION_REFUSALS: ReadonlyMap<number, string> = new Map([
  [10_008, "remote_missing"],
  [10_014, "unknown_emoji"],
  [30_010, "too_many_reactions"],
  [90_001, "reaction_blocked"],
]);

const skipped = (reason: string) => ApplyOutcome.skipped({ reason });

const refusalOf = (error: unknown) =>
  pipe(
    Option.liftPredicate(
      error,
      (value): value is DiscordRequestError => value instanceof DiscordRequestError,
    ),
    Option.flatMap(({ code }) => Option.fromNullable(code)),
    Option.flatMap((code) => Option.fromNullable(REACTION_REFUSALS.get(code))),
  );

const settleRefusal = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(
    Effect.catchSome((error) =>
      Option.map(refusalOf(error), (reason) => Effect.succeed(skipped(reason))),
    ),
  );

const reactedRow = (item: ReactionItem) =>
  ReactionItem.$match(item, {
    Post: ({ postId }) => ({ postId }),
    Reply: ({ commentId }) => ({ commentId }),
  });

interface LiveMessageOptions {
  readonly context: DiscordDeliveryContext;
  readonly objectId: string;
}

const liveMessage = Effect.fn("connect.reactions.discord.liveMessage")(function* ({
  context,
  objectId,
}: LiveMessageOptions) {
  const replica = yield* findDiscordMessageReplica({ objectId, peerId: context.targetPeer.id });

  return pipe(
    replica,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(postedLocation),
  );
});

const liveMessageFor = Effect.fn("connect.reactions.discord.messageFor")(function* (
  context: DiscordDeliveryContext,
  item: ReactionItem,
) {
  const mapped = yield* mapToTarget({
    sourceRow: reactedRow(item),
    targetPeerId: context.targetPeer.id,
    column: "chatMessageId",
  });
  const location = yield* Effect.transposeMapOption(mapped, ({ objectId }) =>
    liveMessage({ context, objectId }),
  ).pipe(Effect.map(Option.flatten));

  return Option.all({ objectId: Option.map(mapped, ({ objectId }) => objectId), location });
});

const addToDiscord = Effect.fn("connect.reactions.discord.add")(function* (
  context: DiscordDeliveryContext,
) {
  const discord = yield* DiscordConnect;

  const { delivery, sourcePeer } = context;
  const source = yield* loadSourceReaction(delivery.sourceRowId);

  if (Option.isNone(source)) return skipped("source_missing");

  const reaction = source.value;
  const emoji = discordReactionEmoji(reaction);

  if (Either.isLeft(emoji)) return skipped(emoji.left);

  const message = yield* liveMessageFor(context, reaction.item);

  if (Option.isNone(message)) return skipped(CONNECT_PARENT_NOT_SHARED_CODE);

  const { objectId, location } = message.value;

  yield* registerReaction({
    connectionId: delivery.connectionId,
    originPeerId: sourcePeer.id,
    reactionId: reaction.id,
    itemObjectId: objectId,
  });

  return yield* discord
    .addOwnReaction({
      channelId: discordMessageChannelId(context, location),
      messageId: location.chatMessageId,
      emoji: { name: emoji.right },
    })
    .pipe(
      withUnarchivedThread(discordMessageThreadId(context, location)),
      Effect.as(ApplyOutcome.delivered()),
      settleRefusal,
    );
});

const removeFromDiscord = Effect.fn("connect.reactions.discord.remove")(function* (
  context: DiscordDeliveryContext,
) {
  const discord = yield* DiscordConnect;

  const { delivery, sourcePeer, targetPeer } = context;
  const itemObjectId = yield* registeredReactionItem({
    originPeerId: sourcePeer.id,
    reactionId: delivery.sourceRowId,
  });

  if (Option.isNone(itemObjectId)) return skipped("not_mirrored");

  const location = yield* liveMessage({ context, objectId: itemObjectId.value });

  if (Option.isNone(location)) return skipped("not_mirrored");

  const channelId = discordMessageChannelId(context, location.value);
  const threadId = discordMessageThreadId(context, location.value);
  const messageId = location.value.chatMessageId;
  const wanted = yield* wantedDiscordBotReactions({
    itemObjectId: itemObjectId.value,
    discordPeerId: targetPeer.id,
  });

  return yield* discord.message({ channelId, messageId }).pipe(
    Effect.map(({ reactions }) =>
      Array.filterMap(reactions, ({ emoji, me }) =>
        pipe(
          emoji.name,
          Option.filter(() => me && Option.isNone(emoji.id)),
          Option.filter((name) => !HashSet.has(wanted, name)),
        ),
      ),
    ),
    Effect.tap((stale) =>
      Effect.forEach(
        stale,
        (name) =>
          discord
            .removeOwnReaction({ channelId, messageId, emoji: { name } })
            .pipe(withUnarchivedThread(threadId)),
        { discard: true },
      ),
    ),
    Effect.map((stale) =>
      Array.isNonEmptyReadonlyArray(stale) ? ApplyOutcome.delivered() : skipped("unchanged"),
    ),
    settleRefusal,
  );
});

export const applyReactionToDiscord = (context: DiscordDeliveryContext) =>
  Effect.if(context.delivery.op === "delete", {
    onTrue: () => removeFromDiscord(context),
    onFalse: () => addToDiscord(context),
  });
