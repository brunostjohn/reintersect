import type { ConnectObjectKind } from "@reintersect/database/generatedClient";
import type { SlackApplyContext, SlackBaseContext, SlackReaction } from "#connect/slack/types";
import { PrismaService } from "@reintersect/database";
import { shortcodeToUnicode } from "@reintersect/slack-export";
import { Effect, Either, Option, pipe } from "effect";
import {
  deleteReactionCopies,
  insertReactionCopy,
  reactionCopyId,
  reactionCopyIds,
  slackReactionKey,
} from "#connect/reactions/copies";
import { ReactionItem } from "#connect/reactions/types";
import { skipped } from "#connect/reintersect/mirror";
import { resolveSlackActor } from "#connect/slack/actors";
import { PreparedSlackReaction } from "#connect/slack/types";

const CARD_KINDS: ReadonlySet<ConnectObjectKind> = new Set(["call", "callSummary", "decision"]);

interface ReactionTargetOptions {
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly ts: string;
}

const reactionTarget = Effect.fn("connect.slack.reactionTarget")(function* ({
  sourcePeerId,
  targetPeerId,
  ts,
}: ReactionTargetOptions) {
  const db = yield* PrismaService;

  const reacted = yield* db.connectReplica
    .findUnique({
      where: { peerId_chatMessageId: { peerId: sourcePeerId, chatMessageId: ts } },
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

export const prepareSlackReaction = Effect.fn("connect.slack.prepareReaction")(function* (
  { delivery, sourcePeer, targetPeer, connection, slack }: SlackBaseContext,
  { ts, reaction, user, added, reactedAt }: SlackReaction,
) {
  const originKey = slackReactionKey({ sourcePeerId: sourcePeer.id, ts, user, reaction });

  if (!added) {
    return Either.right<PreparedSlackReaction>(
      PreparedSlackReaction.Remove({
        copyIds: reactionCopyIds({
          originKey,
          targetPeerId: targetPeer.id,
          sourcePeerId: sourcePeer.id,
          hostPeerId: connection.hostPeerId,
        }),
      }),
    );
  }

  const emoji = shortcodeToUnicode(reaction);

  if (Option.isNone(emoji)) return Either.left("custom_emoji");

  const target = yield* reactionTarget({
    sourcePeerId: sourcePeer.id,
    targetPeerId: targetPeer.id,
    ts,
  });

  if (Either.isLeft(target)) return Either.left(target.left);

  const author = yield* resolveSlackActor({
    sourcePeerId: sourcePeer.id,
    slack,
    slackUserId: user,
  });

  return Either.right<PreparedSlackReaction>(
    PreparedSlackReaction.Add({
      ts,
      copyId: reactionCopyId({ originKey, targetPeerId: targetPeer.id }),
      emoji: emoji.value,
      actorId: author.id,
      createdAt: Option.getOrElse(reactedAt, () => delivery.createdAt),
    }),
  );
});

export const writeSlackReaction = (
  { sourcePeer, targetPeer }: SlackApplyContext,
  prepared: PreparedSlackReaction,
) =>
  PreparedSlackReaction.$match(prepared, {
    Remove: ({ copyIds }) => deleteReactionCopies(copyIds),
    Add: ({ ts, copyId, emoji, actorId, createdAt }) =>
      Effect.flatMap(
        reactionTarget({ sourcePeerId: sourcePeer.id, targetPeerId: targetPeer.id, ts }),
        Either.match({
          onLeft: (reason) => Effect.succeed(skipped(reason)),
          onRight: (item) =>
            insertReactionCopy({ id: copyId, item, actorId, emoji, anchor: null, createdAt }),
        }),
      ),
  });
