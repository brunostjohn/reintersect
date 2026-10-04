import type { Prisma } from "@reintersect/database/generatedClient";
import type { ReactionDecisionOptions, SourceReaction } from "#connect/reactions/types";
import { PrismaService } from "@reintersect/database";
import { CUSTOM_REACTION_KEY_PREFIX } from "@reintersect/effect/schema";
import { unicodeToShortcode } from "@reintersect/slack-export";
import { Effect, Either, Match, Option } from "effect";
import { ORIGIN_ACTOR_SELECT } from "#connect/actors";
import { ReactionDecision, ReactionItem } from "#connect/reactions/types";

const REACTION_SELECT = {
  id: true,
  emoji: true,
  anchor: true,
  createdAt: true,
  actor: { select: ORIGIN_ACTOR_SELECT },
  createdByTeamMember: {
    select: { member: { select: { actor: { select: ORIGIN_ACTOR_SELECT } } } },
  },
} satisfies Prisma.TeamMessageBoardPostReactionSelect &
  Prisma.TeamMessageBoardPostCommentReactionSelect;

type ReactionRow = Prisma.TeamMessageBoardPostReactionGetPayload<{
  select: typeof REACTION_SELECT;
}>;

const toSource = (row: ReactionRow, item: ReactionItem) =>
  ({
    id: row.id,
    emoji: row.emoji,
    anchor: row.anchor,
    createdAt: row.createdAt,
    item,
    reactor: Option.orElse(Option.fromNullable(row.actor), () =>
      Option.fromNullable(row.createdByTeamMember?.member.actor),
    ),
  }) satisfies SourceReaction;

export const loadSourceReaction = Effect.fn("connect.reactions.loadSource")(function* (
  reactionId: string,
) {
  const db = yield* PrismaService;

  const onPost = yield* db.teamMessageBoardPostReaction
    .findUnique({ where: { id: reactionId }, select: { ...REACTION_SELECT, postId: true } })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(onPost)) {
    return Option.some(toSource(onPost.value, ReactionItem.Post({ postId: onPost.value.postId })));
  }

  const onReply = yield* db.teamMessageBoardPostCommentReaction
    .findUnique({ where: { id: reactionId }, select: { ...REACTION_SELECT, commentId: true } })
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(onReply, (row) =>
    toSource(row, ReactionItem.Reply({ commentId: row.commentId })),
  );
});

const isCustomEmoji = (emoji: string) => emoji.startsWith(CUSTOM_REACTION_KEY_PREFIX);

const skip = (reason: string) => ReactionDecision.skip({ reason });

export const reactionDecision = ({ reaction, op, targetPeerId }: ReactionDecisionOptions) =>
  Option.match(reaction.reactor, {
    onNone: () => skip("reactor_missing"),
    onSome: (reactor) =>
      Match.value(reactor).pipe(
        Match.withReturnType<ReactionDecision>(),
        Match.when(
          () => isCustomEmoji(reaction.emoji),
          () => skip("custom_emoji"),
        ),
        Match.when({ kind: Match.is("app", "imported", "agent") }, () => skip("local_author")),
        Match.when(
          ({ kind, sourcePeer }) =>
            kind === "external" && (op !== "backfill" || sourcePeer?.id === targetPeerId),
          () => skip("mirror_echo"),
        ),
        Match.orElse(() => ReactionDecision.apply({ reactor })),
      ),
  });

export const slackReactionName = (reaction: SourceReaction) =>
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
        Match.orElse(() =>
          Either.fromOption(unicodeToShortcode(reaction.emoji), () => "no_slack_emoji"),
        ),
      ),
  });
