import type { ConnectObjectKind } from "@reintersect/database/generatedClient";
import type {
  DiscordInboundBase,
  DiscordInboundContext,
  DiscordInboundEmoji,
  DiscordReactionChange,
} from "#connect/discord/event";
import { PrismaService } from "@reintersect/database";
import { customReactionKey } from "@reintersect/effect/schema";
import { Data, Effect, Either, Match, Option, pipe } from "effect";
import { reactorAuthor, resolveDiscordActor } from "#connect/discord/actors";
import {
  deleteReactionCopies,
  insertReactionCopy,
  reactionCopyId,
  reactionCopyIds,
} from "#connect/reactions/copies";
import { ReactionItem } from "#connect/reactions/types";
import { deliveredWithoutFollowUp, skipped } from "#connect/reintersect/mirror";

const CARD_KINDS: ReadonlySet<ConnectObjectKind> = new Set(["call", "callSummary", "decision"]);

export type PreparedDiscordReaction = Data.TaggedEnum<{
  Add: {
    readonly messageId: string;
    readonly copyId: string;
    readonly emoji: string;
    readonly actorId: string;
    readonly createdAt: Date;
  };
  Remove: { readonly copyIds: ReadonlyArray<string> };
  Clear: { readonly messageId: string; readonly emoji: Option.Option<string> };
}>;

export const PreparedDiscordReaction = Data.taggedEnum<PreparedDiscordReaction>();

interface DiscordReactionKeyOptions {
  readonly sourcePeerId: string;
  readonly messageId: string;
  readonly userId: string;
  readonly emoji: DiscordInboundEmoji;
}

export const discordReactionKey = ({
  sourcePeerId,
  messageId,
  userId,
  emoji,
}: DiscordReactionKeyOptions) => {
  const emojiKey = Option.getOrElse(
    Option.orElse(emoji.id, () => emoji.name),
    () => "unknown",
  );

  return `discord:${sourcePeerId}:${messageId}:${userId}:${emojiKey}`;
};

const reactionEmoji = Effect.fn("connect.discord.reactionEmoji")(function* (
  { targetPeer }: DiscordInboundBase,
  { id, name }: DiscordInboundEmoji,
) {
  const db = yield* PrismaService;

  if (Option.isNone(id)) return name;

  const custom = yield* Effect.transposeMapOption(
    Option.all({ organizationId: Option.fromNullable(targetPeer.organizationId), name }),
    ({ organizationId, name: activeName }) =>
      db.customEmoji.findFirst({
        where: { organizationId, activeName, deletedAt: null },
        select: { id: true },
      }),
  );

  return Option.map(Option.flatMap(custom, Option.fromNullable), (found) =>
    customReactionKey(found.id),
  );
});

interface ReactionTargetOptions {
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly messageId: string;
}

const reactionTarget = Effect.fn("connect.discord.reactionTarget")(function* ({
  sourcePeerId,
  targetPeerId,
  messageId,
}: ReactionTargetOptions) {
  const db = yield* PrismaService;

  const reacted = yield* db.connectReplica
    .findUnique({
      where: { peerId_chatMessageId: { peerId: sourcePeerId, chatMessageId: messageId } },
      select: { objectId: true, object: { select: { kind: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.exists(reacted, ({ object }) => CARD_KINDS.has(object.kind))) {
    return Either.left("unsupported_kind");
  }

  const copy = yield* Effect.transposeMapOption(reacted, ({ objectId }) =>
    db.connectReplica.findUnique({
      where: { objectId_peerId: { objectId, peerId: targetPeerId } },
      select: { state: true, postId: true, commentId: true },
    }),
  ).pipe(Effect.map(Option.flatMap(Option.fromNullable)));
  const item = pipe(
    copy,
    Option.filter(({ state }) => state === "live"),
    Option.flatMap(({ postId, commentId }) =>
      Option.orElse(
        Option.map(Option.fromNullable(postId), (id) => ReactionItem.Post({ postId: id })),
        () =>
          Option.map(Option.fromNullable(commentId), (id) => ReactionItem.Reply({ commentId: id })),
      ),
    ),
  );

  return Either.fromOption(item, () => "not_mirrored");
});

const prepareAdd = Effect.fn("connect.discord.prepareReactionAdd")(function* (
  base: DiscordInboundBase,
  { messageId, userId, emoji, reactor }: Data.TaggedEnum.Value<DiscordReactionChange, "Added">,
) {
  const { delivery, sourcePeer, targetPeer, discord } = base;
  const mapped = yield* reactionEmoji(base, emoji);

  if (Option.isNone(mapped)) return Either.left("custom_emoji");
  if (Option.isNone(reactor)) return Either.left("reactor_unknown");

  const target = yield* reactionTarget({
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    messageId,
  });

  if (Either.isLeft(target)) return Either.left(target.left);

  const author = yield* resolveDiscordActor({
    sourcePeer,
    guildId: discord.guildId,
    author: reactorAuthor(reactor.value),
    at: delivery.createdAt,
  });
  const originKey = discordReactionKey({ sourcePeerId: sourcePeer.id, messageId, userId, emoji });

  return Either.right<PreparedDiscordReaction>(
    PreparedDiscordReaction.Add({
      messageId,
      copyId: reactionCopyId({ originKey, targetPeerId: targetPeer.id }),
      emoji: mapped.value,
      actorId: author.id,
      createdAt: delivery.createdAt,
    }),
  );
});

export const prepareDiscordReaction = (base: DiscordInboundBase, change: DiscordReactionChange) =>
  Match.value(change).pipe(
    Match.tagsExhaustive({
      Added: (added) => prepareAdd(base, added),
      Removed: ({ messageId, userId, emoji }) =>
        Effect.succeed(
          Either.right<PreparedDiscordReaction>(
            PreparedDiscordReaction.Remove({
              copyIds: reactionCopyIds({
                originKey: discordReactionKey({
                  sourcePeerId: base.sourcePeer.id,
                  messageId,
                  userId,
                  emoji,
                }),
                targetPeerId: base.targetPeer.id,
                sourcePeerId: base.sourcePeer.id,
                hostPeerId: base.connection.hostPeerId,
              }),
            }),
          ),
        ),
      Cleared: ({ messageId }) =>
        Effect.succeed(
          Either.right<PreparedDiscordReaction>(
            PreparedDiscordReaction.Clear({ messageId, emoji: Option.none() }),
          ),
        ),
      EmojiCleared: ({ messageId, emoji }) =>
        Effect.map(
          reactionEmoji(base, emoji),
          Option.match({
            onNone: () => Either.left("custom_emoji"),
            onSome: (mapped) =>
              Either.right<PreparedDiscordReaction>(
                PreparedDiscordReaction.Clear({ messageId, emoji: Option.some(mapped) }),
              ),
          }),
        ),
    }),
  );

const clearReactions = Effect.fn("connect.discord.clearReactions")(function* (
  sourcePeerId: string,
  item: ReactionItem,
  emoji: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const where = { actor: { is: { sourcePeerId } }, emoji: Option.getOrUndefined(emoji) };
  const { count } = yield* ReactionItem.$match(item, {
    Post: ({ postId }) =>
      db.teamMessageBoardPostReaction.deleteMany({ where: { ...where, postId } }),
    Reply: ({ commentId }) =>
      db.teamMessageBoardPostCommentReaction.deleteMany({ where: { ...where, commentId } }),
  });

  return count > 0 ? deliveredWithoutFollowUp : skipped("not_mirrored");
});

export const writeDiscordReaction = (
  { sourcePeer, targetPeer }: DiscordInboundContext,
  prepared: PreparedDiscordReaction,
) => {
  const target = (messageId: string) =>
    reactionTarget({ sourcePeerId: sourcePeer.id, targetPeerId: targetPeer.id, messageId });

  return PreparedDiscordReaction.$match(prepared, {
    Remove: ({ copyIds }) => deleteReactionCopies(copyIds),
    Add: ({ messageId, copyId, emoji, actorId, createdAt }) =>
      Effect.flatMap(
        target(messageId),
        Either.match({
          onLeft: (reason) => Effect.succeed(skipped(reason)),
          onRight: (item) =>
            insertReactionCopy({ id: copyId, item, actorId, emoji, anchor: null, createdAt }),
        }),
      ),
    Clear: ({ messageId, emoji }) =>
      Effect.flatMap(
        target(messageId),
        Either.match({
          onLeft: (reason) => Effect.succeed(skipped(reason)),
          onRight: (item) => clearReactions(sourcePeer.id, item, emoji),
        }),
      ),
  });
};
