import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, windowOf } from "./records.ts";
import { redactIds, redactPayloads } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, pageRows } from "./scope.ts";

const SNAPSHOT_KEYSET = { id: Prisma.sql`snapshot."id"`, at: Prisma.sql`snapshot."createdAt"` };

export const placementInputPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(SNAPSHOT_KEYSET)}
    FROM "PlacementInputSnapshot" AS snapshot
    JOIN "Team" AS circle ON circle."id" = snapshot."teamId"
    WHERE ${eligibleCircle(request.scope)}
      ${keysetPage(SNAPSHOT_KEYSET, request)}
  `);

export const placementInputRecords = Effect.fn("circleChat.export.placementInputRecords")(
  function* (ids: ReadonlyArray<string>, context: FeedContext) {
    const db = yield* PrismaService;

    const rows = inIdOrder(
      ids,
      yield* db.placementInputSnapshot.findMany({ where: { id: { in: [...ids] } } }),
    );
    const pseudonymiser = pseudonymiserFor(
      context,
      Array.map(rows, ({ teamId, createdAt }) => windowOf(teamId, createdAt)),
    );

    return Array.map(rows, (row) => {
      const window = windowOf(row.teamId, row.createdAt);
      const { withheld, payloads } = redactPayloads({
        payloads: { input: row.input },
        declared: [...row.messageIds, ...row.postIds],
        gone: context.gone,
      });

      return {
        id: row.id,
        circleId: row.teamId,
        requestKey: row.requestKey,
        pass: row.pass,
        contractVersion: row.contractVersion,
        at: row.at.toISOString(),
        messageIds: redactIds(context.gone, row.messageIds),
        conversationIds: redactIds(context.gone, row.postIds),
        input: pseudonymiser.json(window, payloads.input),
        redacted: withheld,
        createdAt: row.createdAt.toISOString(),
        window,
      };
    });
  },
);
