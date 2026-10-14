import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, scrubNullable, windowOf } from "./records.ts";
import { DELETED, redactIds } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, pageRows } from "./scope.ts";

const CORRECTION_KEYSET = {
  id: Prisma.sql`correction."id"`,
  at: Prisma.sql`correction."createdAt"`,
};

export const correctionPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(CORRECTION_KEYSET)}
    FROM "ConversationCorrection" AS correction
    JOIN "Team" AS circle ON circle."id" = correction."teamId"
    WHERE ${eligibleCircle(request.scope)}
      ${keysetPage(CORRECTION_KEYSET, request)}
  `);

const CORRECTION_SELECT = {
  id: true,
  teamId: true,
  kind: true,
  messageIds: true,
  fromPostId: true,
  toPostId: true,
  fromPhase: true,
  toPhase: true,
  fromStatusId: true,
  toStatusId: true,
  fromStatusLabel: true,
  fromTitle: true,
  toTitle: true,
  agreedStatement: true,
  cardRevision: true,
  createdAt: true,
  actor: { select: { kind: true, member: { select: { role: true } } } },
} satisfies Prisma.ConversationCorrectionSelect;

export const correctionRecords = Effect.fn("circleChat.export.correctionRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.conversationCorrection.findMany({
      where: { id: { in: [...ids] } },
      select: CORRECTION_SELECT,
    }),
  );
  const pseudonymiser = pseudonymiserFor(
    context,
    Array.map(rows, ({ teamId, createdAt }) => windowOf(teamId, createdAt)),
  );

  return Array.map(rows, ({ teamId, actor, messageIds, createdAt, ...row }) => {
    const window = windowOf(teamId, createdAt);
    const isGone = (id: string | null) => id !== null && context.gone.has(id);
    const scrubUnless = (gone: boolean, value: string | null) =>
      gone && value !== null ? DELETED : scrubNullable({ pseudonymiser, window, value });
    const conversationGone = isGone(row.fromPostId) || isGone(row.toPostId);

    return {
      ...row,
      circleId: teamId,
      messageIds: redactIds(context.gone, messageIds),
      fromPostId: isGone(row.fromPostId) ? DELETED : row.fromPostId,
      toPostId: isGone(row.toPostId) ? DELETED : row.toPostId,
      actorRole: Option.getOrNull(
        Option.orElse(Option.fromNullable(actor?.member?.role), () =>
          Option.fromNullable(actor?.kind),
        ),
      ),
      fromStatusLabel: scrubUnless(false, row.fromStatusLabel),
      fromTitle: scrubUnless(conversationGone, row.fromTitle),
      toTitle: scrubUnless(conversationGone, row.toTitle),
      agreedStatement: scrubUnless(
        Array.some(messageIds, (id) => context.gone.has(id)),
        row.agreedStatement,
      ),
      createdAt: createdAt.toISOString(),
      window,
    };
  });
});
