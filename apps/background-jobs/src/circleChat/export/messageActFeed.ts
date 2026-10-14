import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, windowOf } from "./records.ts";
import { eligibleCircle, keyed, keysetPage, liveMessage, pageRows } from "./scope.ts";

const ACT_KEYSET = { id: Prisma.sql`act."id"`, at: Prisma.sql`act."updatedAt"` };

export const messageActPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(ACT_KEYSET)}
    FROM "MessageActLog" AS act
    JOIN "TeamMessageBoardPostComment" AS message ON message."id" = act."messageId"
    JOIN "Team" AS circle ON circle."id" = act."teamId"
    WHERE ${eligibleCircle(request.scope)}
      AND ${liveMessage(request.scope, "message")}
      ${keysetPage(ACT_KEYSET, request)}
  `);

export const messageActRecords = Effect.fn("circleChat.export.messageActRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.messageActLog.findMany({ where: { id: { in: [...ids] } } }),
  );
  const pseudonymiser = pseudonymiserFor(context, []);

  return Array.map(rows, (row) => ({
    id: row.id,
    circleId: row.teamId,
    messageId: row.messageId,
    path: row.path,
    rulesVersion: row.rulesVersion,
    acts: row.acts,
    addressedTo: Array.map(row.addressedTo, pseudonymiser.person),
    confidence: row.confidence,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    window: windowOf(row.teamId, row.updatedAt),
  }));
});
