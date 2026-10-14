import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, isoOrNull, scrubNullable, windowOf } from "./records.ts";
import { redactIds } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, pageRows } from "./scope.ts";

const STATUS_KEYSET = { id: Prisma.sql`status."id"`, at: Prisma.sql`status."updatedAt"` };

export const circleStatusPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(STATUS_KEYSET)}
    FROM "CircleStatus" AS status
    JOIN "Team" AS circle ON circle."id" = status."teamId"
    WHERE ${eligibleCircle(request.scope)}
      ${keysetPage(STATUS_KEYSET, request)}
  `);

export const circleStatusRecords = Effect.fn("circleChat.export.circleStatusRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(ids, yield* db.circleStatus.findMany({ where: { id: { in: [...ids] } } }));
  const pseudonymiser = pseudonymiserFor(
    context,
    Array.map(rows, ({ teamId, updatedAt }) => windowOf(teamId, updatedAt)),
  );

  return Array.map(rows, (status) => {
    const window = windowOf(status.teamId, status.updatedAt);

    return {
      id: status.id,
      circleId: status.teamId,
      phase: status.phase,
      label: pseudonymiser.text(window, status.label),
      proposedLabel: scrubNullable({ pseudonymiser, window, value: status.proposedLabel }),
      icon: status.icon,
      state: status.state,
      position: status.position,
      exampleConversationIds: redactIds(context.gone, status.examplePostIds),
      requestKey: status.requestKey,
      reviewedById: Option.getOrNull(
        Option.map(Option.fromNullable(status.reviewedByMemberId), pseudonymiser.person),
      ),
      reviewedAt: isoOrNull(status.reviewedAt),
      createdAt: status.createdAt.toISOString(),
      updatedAt: status.updatedAt.toISOString(),
      window,
    };
  });
});
