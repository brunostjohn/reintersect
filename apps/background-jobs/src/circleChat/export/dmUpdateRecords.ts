import type { FeedContext } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { DM_MESSAGE_SELECT, dmChatMessage } from "#dmExtras/load";
import { pairFromMembers } from "#dmExtras/pair";
import { dmWindowOf } from "./dmScope.ts";
import { pseudonymiseMessage } from "./messageFeed.ts";
import { pseudonymiserFor } from "./pseudonymise.ts";

export const DM_EDIT_PREFIX = "de:";

export const DM_REACTION_PREFIX = "dr:";

export const editedMessageId = (key: string) => key.split(":")[0] ?? key;

export const dmEditRecords = Effect.fn("circleChat.export.dmEditRecords")(function* (
  keys: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = yield* db.memberChatMessage.findMany({
    where: { id: { in: Array.map(keys, editedMessageId) } },
    select: DM_MESSAGE_SELECT,
  });
  const keyed = pseudonymiserFor(context, []);
  const pairOf = (row: (typeof rows)[number]) =>
    pairFromMembers(row.fromMemberId, row.toMemberId, context.people.organizationId);
  const windowOf = (row: (typeof rows)[number]) =>
    dmWindowOf(keyed, row.editedAt ?? row.createdAt)(pairOf(row));
  const pseudonymiser = pseudonymiserFor(context, Array.map(rows, windowOf));
  const byId = new Map(Array.map(rows, (row) => [row.id, row] as const));

  return Array.filterMap(keys, (key) =>
    Option.map(Option.fromNullable(byId.get(editedMessageId(key))), (row) => {
      const pair = pairOf(row);

      return {
        id: `${DM_EDIT_PREFIX}${key}`,
        kind: "edited",
        messageId: row.id,
        pair: [pseudonymiser.person(pair.memberAId), pseudonymiser.person(pair.memberBId)],
        message: pseudonymiseMessage({
          message: dmChatMessage(row, pair),
          window: windowOf(row),
          pseudonymiser,
          gone: context.gone,
        }),
        at: (row.editedAt ?? row.createdAt).toISOString(),
        window: windowOf(row),
      };
    }),
  );
});

export const dmReactionRecords = Effect.fn("circleChat.export.dmReactionRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const reactions = yield* db.memberChatMessageReaction.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      messageId: true,
      emoji: true,
      memberId: true,
      createdAt: true,
      message: { select: { fromMemberId: true, toMemberId: true } },
    },
  });
  const pseudonymiser = pseudonymiserFor(context, []);

  return Array.map(reactions, (reaction) => {
    const pair = pairFromMembers(
      reaction.message.fromMemberId,
      reaction.message.toMemberId,
      context.people.organizationId,
    );

    return {
      id: `${DM_REACTION_PREFIX}${reaction.id}`,
      kind: "reaction_added",
      messageId: reaction.messageId,
      pair: [pseudonymiser.person(pair.memberAId), pseudonymiser.person(pair.memberBId)],
      reactionId: reaction.id,
      emoji: reaction.emoji,
      actorId: pseudonymiser.person(reaction.memberId),
      at: reaction.createdAt.toISOString(),
      window: dmWindowOf(pseudonymiser, reaction.createdAt)(pair),
    };
  });
});
