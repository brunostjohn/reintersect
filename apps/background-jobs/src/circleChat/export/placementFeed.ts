import type { FeedContext, PageRequest } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option } from "effect";
import { pseudonymiserFor } from "./pseudonymise.ts";
import { inIdOrder, windowOf } from "./records.ts";
import { redactJson, redactText } from "./redact.ts";
import { eligibleCircle, keyed, keysetPage, liveMessage, pageRows } from "./scope.ts";

const PLACEMENT_KEYSET = {
  id: Prisma.sql`placement."id"`,
  at: Prisma.sql`placement."createdAt"`,
};

export const placementPageRows = (request: PageRequest) =>
  pageRows(Prisma.sql`
    SELECT ${keyed(PLACEMENT_KEYSET)}
    FROM "MessagePlacementLog" AS placement
    JOIN "TeamMessageBoardPostComment" AS message ON message."id" = placement."messageId"
    JOIN "Team" AS circle ON circle."id" = placement."teamId"
    WHERE ${eligibleCircle(request.scope)}
      AND ${liveMessage(request.scope, "message")}
      ${keysetPage(PLACEMENT_KEYSET, request)}
  `);

const PLACEMENT_SELECT = {
  id: true,
  messageId: true,
  teamId: true,
  requestKey: true,
  pass: true,
  role: true,
  pipeline: true,
  provider: true,
  tier: true,
  model: true,
  promptVersion: true,
  rulesVersion: true,
  scorerVersion: true,
  contractVersion: true,
  candidates: true,
  chosen: true,
  confidence: true,
  provisional: true,
  outcome: true,
  fallbackReason: true,
  filing: true,
  source: true,
  actorId: true,
  correctionId: true,
  overridesPlacementId: true,
  batchId: true,
  batchPosition: true,
  inBatchRef: true,
  rule: true,
  rawChosen: true,
  rawConfidence: true,
  moveDecision: true,
  calls: true,
  latencyMs: true,
  costUsd: true,
  createdAt: true,
} satisfies Prisma.MessagePlacementLogSelect;

export const placementRecords = Effect.fn("circleChat.export.placementRecords")(function* (
  ids: ReadonlyArray<string>,
  context: FeedContext,
) {
  const db = yield* PrismaService;

  const rows = inIdOrder(
    ids,
    yield* db.messagePlacementLog.findMany({
      where: { id: { in: [...ids] } },
      select: PLACEMENT_SELECT,
    }),
  );
  const pseudonymiser = pseudonymiserFor(
    context,
    Array.map(rows, ({ teamId, createdAt }) => windowOf(teamId, createdAt)),
  );
  const redact = (value: string | null) =>
    Option.getOrNull(
      Option.map(Option.fromNullable(value), (text) => redactText(context.gone, text)),
    );

  return Array.map(rows, ({ teamId, actorId, candidates, calls, createdAt, ...row }) => {
    const window = windowOf(teamId, createdAt);

    return {
      ...row,
      chosen: redact(row.chosen),
      rawChosen: redact(row.rawChosen),
      circleId: teamId,
      actorId: actorId === null ? null : pseudonymiser.person(actorId),
      candidates: pseudonymiser.json(window, redactJson(context.gone, candidates)),
      calls: pseudonymiser.json(window, redactJson(context.gone, calls)),
      createdAt: createdAt.toISOString(),
      window,
    };
  });
});
