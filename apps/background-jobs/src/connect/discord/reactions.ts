import type { SourceReaction } from "#connect/reactions/types";
import { PrismaService } from "@reintersect/database";
import { CUSTOM_REACTION_KEY_PREFIX } from "@reintersect/effect/schema";
import { Array, Effect, Either, HashSet, Match, Option } from "effect";
import { DISCORD_FOLLOW_REACTION, DISCORD_RESOLVED_REACTION } from "#connect/discord/types";
import { anchorsResolvedConversation } from "#connect/messages/location";

const isCustomEmoji = (emoji: string) => emoji.startsWith(CUSTOM_REACTION_KEY_PREFIX);

export const discordReactionEmoji = (reaction: SourceReaction) =>
  Option.match(reaction.reactor, {
    onNone: () => Either.left("reactor_missing"),
    onSome: (reactor) =>
      Match.value(reactor).pipe(
        Match.withReturnType<Either.Either<string, string>>(),
        Match.when(
          () => isCustomEmoji(reaction.emoji),
          () => Either.left("custom_emoji"),
        ),
        Match.when({ kind: Match.is("app", "imported", "agent") }, () =>
          Either.left("local_author"),
        ),
        Match.when({ kind: "external" }, () => Either.left("mirror_echo")),
        Match.when(
          () => reaction.anchor !== null,
          () => Either.left("anchored"),
        ),
        Match.orElse(() => Either.right(reaction.emoji)),
      ),
  });

const memberEmoji = Effect.fn("connect.discord.memberEmoji")(function* (itemObjectId: string) {
  const db = yield* PrismaService;

  const copies = yield* db.connectReplica.findMany({
    where: { objectId: itemObjectId, state: "live" },
    select: { postId: true, commentId: true },
  });
  const memberReaction = { createdByTeamMemberId: { not: null }, actorId: null };
  const onPosts = yield* db.teamMessageBoardPostReaction.findMany({
    where: {
      postId: { in: Array.filterMap(copies, ({ postId }) => Option.fromNullable(postId)) },
      ...memberReaction,
    },
    select: { emoji: true, anchor: true },
  });
  const onReplies = yield* db.teamMessageBoardPostCommentReaction.findMany({
    where: {
      commentId: { in: Array.filterMap(copies, ({ commentId }) => Option.fromNullable(commentId)) },
      ...memberReaction,
    },
    select: { emoji: true, anchor: true },
  });

  return HashSet.fromIterable(
    Array.filterMap([...onPosts, ...onReplies], ({ emoji, anchor }) =>
      Option.liftPredicate(emoji, () => anchor === null && !isCustomEmoji(emoji)),
    ),
  );
});

export interface WantedDiscordReactionsOptions {
  readonly itemObjectId: string;
  readonly discordPeerId: string;
}

const acknowledgementEmoji = Effect.fn("connect.discord.acknowledgementEmoji")(function* ({
  itemObjectId,
  discordPeerId,
}: WantedDiscordReactionsOptions) {
  const db = yield* PrismaService;

  const replica = yield* db.connectReplica.findUnique({
    where: { objectId_peerId: { objectId: itemObjectId, peerId: discordPeerId } },
    select: { burstState: true },
  });
  const acknowledged = Option.exists(
    Option.fromNullable(replica?.burstState),
    (state) => state.acknowledged,
  );

  return acknowledged ? HashSet.make(DISCORD_FOLLOW_REACTION) : HashSet.empty<string>();
});

const resolutionEmoji = Effect.fn("connect.discord.resolutionEmoji")(function* ({
  itemObjectId,
  discordPeerId,
}: WantedDiscordReactionsOptions) {
  const db = yield* PrismaService;

  const resolved = yield* db.connectReplica.count({
    where: {
      objectId: itemObjectId,
      state: "live",
      peer: { role: "host" },
      post: { is: { currentDecision: { is: { crossable: true } } } },
    },
  });
  const checked = yield* Effect.if(resolved > 0, {
    onTrue: () => Effect.succeed(true),
    onFalse: () => anchorsResolvedConversation({ itemObjectId, chatPeerId: discordPeerId }),
  });

  return checked ? HashSet.make(DISCORD_RESOLVED_REACTION) : HashSet.empty<string>();
});

export const wantedDiscordBotReactions = Effect.fn("connect.discord.wantedBotReactions")(function* (
  options: WantedDiscordReactionsOptions,
) {
  const members = yield* memberEmoji(options.itemObjectId);
  const acknowledgement = yield* acknowledgementEmoji(options);
  const resolution = yield* resolutionEmoji(options);

  return HashSet.union(HashSet.union(members, acknowledgement), resolution);
});
