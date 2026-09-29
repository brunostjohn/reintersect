import type { CircleAgentReaction } from "./contextTypes";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Effect, Option, pipe } from "effect";
import { personLabel } from "#ai/execute/text";
import {
  aggregateReactions,
  reactionKeyToShortcode,
  resolveReactionEmoji,
} from "#emoji/reactionSignals";

export const CIRCLE_AGENT_REACTOR_LABEL = "Reintersect (you)";

interface LoadThreadReactionsOptions {
  readonly orgId: string;
  readonly replyIds: ReadonlyArray<string>;
}

export const loadThreadReactions = Effect.fn("circleAgent.loadThreadReactions")(function* ({
  orgId,
  replyIds,
}: LoadThreadReactionsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostCommentReaction.findMany({
    where: { commentId: { in: [...replyIds] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      commentId: true,
      emoji: true,
      createdAt: true,
      actorId: true,
      createdByTeamMember: {
        select: {
          member: { select: { id: true, user: { select: { firstName: true, lastName: true } } } },
        },
      },
    },
  });
  const reactors = Array.filterMap(rows, (row) =>
    pipe(
      Option.fromNullable(row.createdByTeamMember?.member),
      Option.map(({ id, user }) => ({ memberId: id, name: personLabel(user) })),
      Option.orElse(() =>
        Option.as(
          Option.liftPredicate(row.actorId, (actorId) => actorId === CIRCLE_AGENT_ACTOR_ID),
          { memberId: CIRCLE_AGENT_ACTOR_ID, name: CIRCLE_AGENT_REACTOR_LABEL },
        ),
      ),
      Option.map((reactor) => ({ ...reactor, row })),
    ),
  );
  const namesById = yield* resolveReactionEmoji({
    orgId,
    keys: Array.map(reactors, ({ row }) => row.emoji),
  });
  const nameOf = (memberId: string) =>
    pipe(
      Array.findFirst(reactors, (reactor) => reactor.memberId === memberId),
      Option.map(({ name }) => name),
      Option.getOrElse(() => ""),
    );

  const reactionsOf = (replyId: string): ReadonlyArray<CircleAgentReaction> =>
    pipe(
      Array.filter(reactors, ({ row }) => row.commentId === replyId),
      Array.map(({ memberId, row }) => ({ key: row.emoji, memberId, createdAt: row.createdAt })),
      (reactions) => aggregateReactions(reactions, (key) => reactionKeyToShortcode(key, namesById)),
      Array.map(({ emoji, count, memberIds }) => ({
        emoji,
        count,
        names: Array.map(memberIds, nameOf),
        fromPeople: Array.some(memberIds, (memberId) => memberId !== CIRCLE_AGENT_ACTOR_ID),
      })),
    );

  return new Map(Array.map(replyIds, (replyId) => [replyId, reactionsOf(replyId)] as const));
});
