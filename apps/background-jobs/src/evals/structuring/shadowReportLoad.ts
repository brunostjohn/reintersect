import type {
  ShadowCorrectionRow,
  ShadowPlacementRow,
  ShadowReportWindow,
} from "#evals/structuring/types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { scanKeyset } from "#lib/jobs/keysetScan";

const PAGE_SIZE = 5000;

const NEW_CANDIDATE = "new";

const CandidatesSchema = Schema.Array(
  Schema.Struct({ candidateSource: Schema.optional(Schema.String) }),
);

const PLACEMENT_SELECT = {
  id: true,
  teamId: true,
  messageId: true,
  requestKey: true,
  pass: true,
  role: true,
  pipeline: true,
  provider: true,
  source: true,
  chosen: true,
  candidates: true,
  provisional: true,
  outcome: true,
  batchPosition: true,
  latencyMs: true,
  costUsd: true,
  createdAt: true,
  message: { select: { createdAt: true } },
} satisfies Prisma.MessagePlacementLogSelect;

const startOf = (dt: string) => new Date(`${dt}T00:00:00.000Z`);

const windowWhere = ({ since, until, teamId, organizationId }: ShadowReportWindow) => ({
  createdAt: { gte: startOf(since), lt: Option.getOrUndefined(Option.map(until, startOf)) },
  teamId: Option.getOrUndefined(teamId),
  team: Option.getOrUndefined(Option.map(organizationId, (orgId) => ({ orgId }))),
});

const choseNew = (candidates: unknown) =>
  Option.exists(Schema.decodeUnknownOption(CandidatesSchema)(candidates), (entries) =>
    Array.some(entries, ({ candidateSource }) => candidateSource === NEW_CANDIDATE),
  );

const loadPlacementRows = Effect.fn("evals.structuring.shadowReport.placements")(function* (
  options: ShadowReportWindow,
) {
  const db = yield* PrismaService;

  const where = windowWhere(options);
  const { rows } = yield* scanKeyset({
    pageSize: PAGE_SIZE,
    cursorOf: ({ id }) => id,
    loadPage: (after: string | null) =>
      db.messagePlacementLog.findMany({
        where: after === null ? where : { ...where, id: { gt: after } },
        orderBy: { id: "asc" },
        take: PAGE_SIZE,
        select: PLACEMENT_SELECT,
      }),
  });

  return Array.map(
    rows,
    ({ candidates, createdAt, message, ...row }) =>
      ({
        ...row,
        chosenNew: choseNew(candidates),
        messageAtMs: message.createdAt.getTime(),
        atMs: createdAt.getTime(),
      }) satisfies ShadowPlacementRow,
  );
});

const loadCorrectionRows = Effect.fn("evals.structuring.shadowReport.corrections")(function* (
  options: ShadowReportWindow,
) {
  const db = yield* PrismaService;

  const corrections = yield* db.conversationCorrection.findMany({
    where: windowWhere(options),
    select: { kind: true, messageIds: true },
  });

  return Array.map(
    corrections,
    ({ kind, messageIds }) => ({ kind, messages: messageIds.length }) satisfies ShadowCorrectionRow,
  );
});

export const loadShadowReportInput = (options: ShadowReportWindow) =>
  Effect.all({ rows: loadPlacementRows(options), corrections: loadCorrectionRows(options) });
