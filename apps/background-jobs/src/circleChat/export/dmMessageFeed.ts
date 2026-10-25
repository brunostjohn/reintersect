import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { DM_MESSAGE_SELECT, dmChatMessage, timedReactionsOf } from "#dmExtras/load";
import { pairFromMembers } from "#dmExtras/pair";
import { dmWindowOf, eligibleOrganization, liveDmMessage } from "./dmScope.ts";
import { pseudonymiseMessage } from "./messageFeed.ts";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder } from "./records.ts";
import { keyed, keysetPage, pageRows } from "./scope.ts";

const DM_KEYSET = {
  id: Prisma.sql`message."id"`,
  at: Prisma.sql`GREATEST(message."createdAt", imported."materializedAt")`,
};

export const dmMessagePageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(DM_KEYSET)}
    FROM "MemberChatMessage" AS message
    JOIN "member" AS author ON author."id" = message."fromMemberId"
    LEFT JOIN "ChatImportDirectMessage" AS imported
      ON imported."materializedMessageId" = message."id"
    WHERE message."kind"::text = 'message'
      AND message."uploadStaged" = false
      AND ${eligibleOrganization(request.scope, Prisma.sql`author."organizationId"`)}
      AND ${liveDmMessage(Prisma.sql`message."id"`)}
      ${keysetPage(DM_KEYSET, request)}
  `);

export const dmMessageRecords = Effect.fn("circleChat.export.dmMessageRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.memberChatMessage.findMany({
      where: { id: { in: [...ids] } },
      select: DM_MESSAGE_SELECT,
    }),
  );
  const pairs = Array.map(rows, ({ fromMemberId, toMemberId }) =>
    pairFromMembers(fromMemberId, toMemberId, context.people.organizationId),
  );
  const keys = pseudonymiserFor(context, []);
  const windows = Array.zipWith(rows, pairs, (row, pair) => dmWindowOf(keys, row.createdAt)(pair));
  const pseudonymiser = pseudonymiserFor(context, windows);

  return Array.zipWith(Array.zip(rows, pairs), windows, ([row, pair], window) => ({
    ...pseudonymiseMessage({
      message: dmChatMessage(row, pair),
      window,
      pseudonymiser,
      gone: context.gone,
    }),
    timedReactions: Array.map(timedReactionsOf(row), ({ emoji, actorId, atMs }) => ({
      emoji,
      actorId: pseudonymiser.person(actorId),
      at: new Date(atMs).toISOString(),
    })),
    pair: [pseudonymiser.person(pair.memberAId), pseudonymiser.person(pair.memberBId)],
    window,
  }));
});
