import type { PlacementLogRow } from "#circleChat/place/logRows";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, Schema } from "effect";

const LoggedCandidatesSchema = Schema.Array(
  Schema.Struct({
    candidate: Schema.String,
    candidateSource: Schema.String,
    titleHint: Schema.optional(Schema.String),
  }),
);

export const writePlacementLogRows = Effect.fn("circleChat.log.write")(function* (
  rows: ReadonlyArray<PlacementLogRow>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(rows)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    INSERT INTO "MessagePlacementLog" (
      "id", "teamId", "messageId", "requestKey", "pass", "role", "pipeline", "provider", "tier",
      "model", "promptVersion", "rulesVersion", "scorerVersion", "contractVersion", "candidates",
      "chosen", "confidence", "provisional", "outcome", "fallbackReason", "filing", "source",
      "batchId", "batchPosition", "inBatchRef", "rule", "rawChosen", "rawConfidence",
      "moveDecision", "calls", "latencyMs", "costUsd", "createdAt"
    )
    SELECT
      entry."id", entry."teamId", entry."messageId", entry."requestKey", entry."pass",
      entry."role"::"PlacementRole", entry."pipeline", entry."provider", entry."tier",
      entry."model", entry."promptVersion", entry."rulesVersion", entry."scorerVersion",
      entry."contractVersion", entry."candidates"::jsonb, entry."chosen", entry."confidence",
      entry."provisional", entry."outcome"::"PlacementOutcome", entry."fallbackReason",
      entry."filing"::"MessageFiling", 'structurer'::"PlacementSource", entry."batchId",
      entry."batchPosition", entry."inBatchRef", entry."rule", entry."rawChosen",
      entry."rawConfidence", entry."moveDecision", entry."calls"::jsonb,
      round(entry."latencyMs"), entry."costUsd", (now() AT TIME ZONE 'UTC')
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS entry(
      "id" text, "teamId" text, "messageId" text, "requestKey" text, "pass" text, "role" text,
      "pipeline" text, "provider" text, "tier" integer, "model" text, "promptVersion" text,
      "rulesVersion" text, "scorerVersion" text, "contractVersion" text, "candidates" text,
      "chosen" text, "confidence" double precision, "provisional" boolean, "outcome" text,
      "fallbackReason" text, "filing" text, "batchId" text, "batchPosition" integer,
      "inBatchRef" text, "rule" text, "rawChosen" text, "rawConfidence" double precision,
      "moveDecision" text, "calls" text, "latencyMs" double precision,
      "costUsd" double precision
    )
    ON CONFLICT ("requestKey", "messageId", "role") DO NOTHING
  `);
});

export interface LoggedDecision {
  readonly messageId: string;
  readonly chosen: Option.Option<string>;
  readonly confidence: number;
  readonly provisional: boolean;
  readonly titleHints: ReadonlyMap<string, string>;
}

export const loadLoggedDecisions = Effect.fn("circleChat.log.loadDecisions")(function* (
  requestKey: string,
) {
  const db = yield* PrismaService;

  const rows = yield* db.messagePlacementLog.findMany({
    where: { requestKey, role: "primary" },
    select: {
      messageId: true,
      chosen: true,
      confidence: true,
      provisional: true,
      candidates: true,
    },
  });

  return Array.map(
    rows,
    (row): LoggedDecision => ({
      messageId: row.messageId,
      chosen: Option.fromNullable(row.chosen),
      confidence: row.confidence ?? 0,
      provisional: row.provisional,
      titleHints: new Map(
        Array.filterMap(
          Option.getOrElse(
            Schema.decodeUnknownOption(LoggedCandidatesSchema)(row.candidates),
            () => [],
          ),
          ({ candidate, titleHint }) =>
            Option.map(Option.fromNullable(titleHint), (hint) => [candidate, hint] as const),
        ),
      ),
    }),
  );
});

export const failLoggedRequest = Effect.fn("circleChat.log.failRequest")(function* (
  requestKey: string,
) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    UPDATE "MessagePlacementLog"
    SET "outcome" = 'failed'::"PlacementOutcome"
    WHERE "requestKey" = ${requestKey} AND "role" = 'primary' AND "outcome" = 'logged'
      AND "chosen" IS NOT NULL
  `);
});
