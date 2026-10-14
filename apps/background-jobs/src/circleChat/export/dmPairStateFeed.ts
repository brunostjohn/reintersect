import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { dmWindowOf, eligibleOrganization } from "./dmScope.ts";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, isoOrNull, scrubNullable } from "./records.ts";
import { DELETED, redactIds } from "./redact.ts";
import { keyed, keysetPage, pageRows } from "./scope.ts";

const RUN_KEYSET = { id: Prisma.sql`run."id"`, at: Prisma.sql`run."createdAt"` };

export const dmPairStatePageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(RUN_KEYSET)}
    FROM "DmPairStateRun" AS run
    WHERE ${eligibleOrganization(request.scope, Prisma.sql`run."organizationId"`)}
      ${keysetPage(RUN_KEYSET, request)}
  `);

export const dmPairStateRecords = Effect.fn("circleChat.export.dmPairStateRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.dmPairStateRun.findMany({ where: { id: { in: [...ids] } } }),
  );
  const keys = pseudonymiserFor(context, []);
  const pseudonymiser = pseudonymiserFor(
    context,
    Array.map(rows, (run) => dmWindowOf(keys, run.createdAt)(run)),
  );
  const isGone = (id: string | null) => id !== null && context.gone.has(id);

  return Array.map(rows, (run) => {
    const window = dmWindowOf(keys, run.createdAt)(run);
    const agreedGone =
      isGone(run.agreedMessageId) || Array.some(run.agreedEvidenceMessageIds, isGone);

    return {
      id: run.id,
      pair: [pseudonymiser.person(run.memberAId), pseudonymiser.person(run.memberBId)],
      revision: run.revision,
      source: run.source,
      actorId: Option.getOrNull(
        Option.map(Option.fromNullable(run.actorMemberId), pseudonymiser.person),
      ),
      requestKey: scrubNullable({ pseudonymiser, window, value: run.requestKey }),
      settledTaskLogId: run.settledTaskLogId,
      messageIds: redactIds(context.gone, run.messageIds),
      waitingOn: Array.map(run.waitingOnMemberIds, pseudonymiser.person),
      waitingEvidenceMessageIds: redactIds(context.gone, run.waitingEvidenceMessageIds),
      waitingSince: isoOrNull(run.waitingSince),
      agreedMessageId: isGone(run.agreedMessageId) ? DELETED : run.agreedMessageId,
      agreedStatement:
        agreedGone && run.agreedStatement !== null
          ? DELETED
          : scrubNullable({ pseudonymiser, window, value: run.agreedStatement }),
      agreedEvidenceMessageIds: redactIds(context.gone, run.agreedEvidenceMessageIds),
      agreedAt: isoOrNull(run.agreedAt),
      agreedClearedAt: isoOrNull(run.agreedClearedAt),
      settledAskAt: isoOrNull(run.settledAskAt),
      settledHeardThroughAt: isoOrNull(run.settledHeardThroughAt),
      structuredAt: isoOrNull(run.structuredAt),
      createdAt: run.createdAt.toISOString(),
      window,
    };
  });
});
