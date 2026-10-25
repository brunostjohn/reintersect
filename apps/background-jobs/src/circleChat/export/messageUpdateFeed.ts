import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { eligibleOrganization, liveDmMessage } from "./dmScope.ts";
import {
  DM_EDIT_PREFIX,
  DM_REACTION_PREFIX,
  dmEditRecords,
  dmReactionRecords,
  editedMessageId,
} from "./dmUpdateRecords.ts";
import { pseudonymiseMessage } from "./messageFeed.ts";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { idsWithPrefix, inIdOrder, windowOf } from "./records.ts";
import { eligibleCircle, keyed, keysetPage, liveMessage, pageRows } from "./scope.ts";

const UPDATE_PREFIX = {
  edit: "e:",
  reaction: "r:",
  removal: "x:",
  dmEdit: DM_EDIT_PREFIX,
  dmReaction: DM_REACTION_PREFIX,
} as const;

const editKey = (prefix: string, alias: string) =>
  Prisma.raw(
    `'${prefix}' || "${alias}"."id" || ':' || floor(extract(epoch FROM "${alias}"."editedAt") * 1000)::bigint`,
  );

const prefixed = (prefix: string, column: string) => Prisma.raw(`'${prefix}' || ${column}`);

const updateHistory = (request: PageRequest) => Prisma.sql`
  SELECT ${editKey(UPDATE_PREFIX.edit, "message")} AS "id", message."editedAt" AS "at"
  FROM "TeamMessageBoardPostComment" AS message
  JOIN "CircleStreamEntry" AS entry ON entry."messageId" = message."id"
  JOIN "Team" AS circle ON circle."id" = message."teamId"
  WHERE message."editedAt" IS NOT NULL
    AND ${eligibleCircle(request.scope)}
    AND ${liveMessage(request.scope, "message")}
  UNION ALL
  SELECT ${prefixed(UPDATE_PREFIX.reaction, `reaction."id"`)}, reaction."createdAt"
  FROM "TeamMessageBoardPostCommentReaction" AS reaction
  JOIN "TeamMessageBoardPostComment" AS message ON message."id" = reaction."commentId"
  JOIN "CircleStreamEntry" AS entry ON entry."messageId" = message."id"
  JOIN "Team" AS circle ON circle."id" = message."teamId"
  WHERE ${eligibleCircle(request.scope)} AND ${liveMessage(request.scope, "message")}
  UNION ALL
  SELECT ${prefixed(UPDATE_PREFIX.removal, `removal."id"`)}, removal."removedAt"
  FROM "CommentReactionRemoval" AS removal
  JOIN "TeamMessageBoardPostComment" AS message ON message."id" = removal."commentId"
  JOIN "CircleStreamEntry" AS entry ON entry."messageId" = message."id"
  JOIN "Team" AS circle ON circle."id" = removal."teamId"
  WHERE ${eligibleCircle(request.scope)} AND ${liveMessage(request.scope, "message")}
  UNION ALL
  SELECT ${editKey(UPDATE_PREFIX.dmEdit, "message")}, message."editedAt"
  FROM "MemberChatMessage" AS message
  JOIN "member" AS author ON author."id" = message."fromMemberId"
  WHERE message."kind"::text = 'message'
    AND message."uploadStaged" = false
    AND message."editedAt" IS NOT NULL
    AND ${eligibleOrganization(request.scope, Prisma.sql`author."organizationId"`)}
    AND ${liveDmMessage(Prisma.sql`message."id"`)}
  UNION ALL
  SELECT ${prefixed(UPDATE_PREFIX.dmReaction, `reaction."id"`)}, reaction."createdAt"
  FROM "MemberChatMessageReaction" AS reaction
  JOIN "MemberChatMessage" AS message ON message."id" = reaction."messageId"
  JOIN "member" AS author ON author."id" = message."fromMemberId"
  WHERE message."kind"::text = 'message'
    AND message."uploadStaged" = false
    AND ${eligibleOrganization(request.scope, Prisma.sql`author."organizationId"`)}
    AND ${liveDmMessage(Prisma.sql`message."id"`)}
`;

const UPDATE_KEYSET = { id: Prisma.sql`change."id"`, at: Prisma.sql`change."at"` };

export const messageUpdatePageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(UPDATE_KEYSET)}
    FROM (${updateHistory(request)}) AS change
    WHERE change."at" IS NOT NULL
      ${keysetPage(UPDATE_KEYSET, request)}
  `);

const circleEditRecords = Effect.fn("circleChat.export.circleEditRecords")(function* (
  keys: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: { id: { in: Array.map(keys, editedMessageId) } },
    select: STRUCTURING_MESSAGE_SELECT,
  });
  const window = (row: (typeof rows)[number]) =>
    windowOf(row.teamId ?? "", row.editedAt ?? row.createdAt);
  const pseudonymiser = pseudonymiserFor(context, Array.map(rows, window));
  const byId = new Map(Array.map(rows, (row) => [row.id, row] as const));

  return Array.filterMap(keys, (key) =>
    Option.map(Option.fromNullable(byId.get(editedMessageId(key))), (row) => ({
      id: `${UPDATE_PREFIX.edit}${key}`,
      kind: "edited",
      messageId: row.id,
      circleId: row.teamId,
      message: pseudonymiseMessage({
        message: toStructuringMessage(row).message,
        window: window(row),
        pseudonymiser,
        gone: context.gone,
      }),
      at: (row.editedAt ?? row.createdAt).toISOString(),
      window: window(row),
    })),
  );
});

const circleReactionRecords = Effect.fn("circleChat.export.circleReactionRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const reactions = yield* db.teamMessageBoardPostCommentReaction.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      commentId: true,
      emoji: true,
      createdAt: true,
      actorId: true,
      actor: { select: { memberId: true } },
      createdByTeamMember: { select: { memberId: true } },
      comment: { select: { teamId: true } },
    },
  });
  const removals = yield* db.commentReactionRemoval.findMany({ where: { id: { in: [...ids] } } });
  const pseudonymiser = pseudonymiserFor(context, []);
  const actorOf = (candidates: ReadonlyArray<string | null | undefined>) =>
    Option.getOrNull(
      Option.map(
        Array.head(Array.filterMap(candidates, Option.fromNullable)),
        pseudonymiser.person,
      ),
    );

  return [
    ...Array.map(reactions, (reaction) => ({
      id: `${UPDATE_PREFIX.reaction}${reaction.id}`,
      kind: "reaction_added",
      messageId: reaction.commentId,
      circleId: reaction.comment.teamId,
      reactionId: reaction.id,
      emoji: reaction.emoji,
      actorId: actorOf([
        reaction.actor?.memberId,
        reaction.createdByTeamMember?.memberId,
        reaction.actorId,
      ]),
      at: reaction.createdAt.toISOString(),
      window: windowOf(reaction.comment.teamId ?? "", reaction.createdAt),
    })),
    ...Array.map(removals, (removal) => ({
      id: `${UPDATE_PREFIX.removal}${removal.id}`,
      kind: "reaction_removed",
      messageId: removal.commentId,
      circleId: removal.teamId,
      reactionId: removal.reactionId,
      emoji: removal.emoji,
      actorId: actorOf([removal.reactorMemberId, removal.reactorActorId]),
      removedById: actorOf([removal.removedByMemberId]),
      source: removal.source,
      reactedAt: removal.reactedAt.toISOString(),
      at: removal.removedAt.toISOString(),
      window: windowOf(removal.teamId, removal.removedAt),
    })),
  ];
});

export const messageUpdateRecords = Effect.fn("circleChat.export.messageUpdateRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const edits = yield* circleEditRecords(idsWithPrefix(ids, UPDATE_PREFIX.edit), context);
  const reactions = yield* circleReactionRecords(
    [...idsWithPrefix(ids, UPDATE_PREFIX.reaction), ...idsWithPrefix(ids, UPDATE_PREFIX.removal)],
    context,
  );
  const dmEdits = yield* dmEditRecords(idsWithPrefix(ids, UPDATE_PREFIX.dmEdit), context);
  const dmReactions = yield* dmReactionRecords(
    idsWithPrefix(ids, UPDATE_PREFIX.dmReaction),
    context,
  );

  return inIdOrder(ids, [...edits, ...reactions, ...dmEdits, ...dmReactions]);
});
