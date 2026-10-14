import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Option, Schema } from "effect";
import { workspaceFilter } from "./mediaDiscovery";

const RefreshedShares = Schema.Tuple(Schema.Struct({ rowsUpdated: Schema.Number }));

export const processWorkspaceLatestShares = Effect.fn("backfills.circleLinkLatestShares.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("organizationId", request.target.id);

    const workspace = yield* db.organization
      .findFirst({
        where: { AND: [{ id: request.target.id }, { id: workspaceFilter(request.scope) }] },
        select: { id: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(workspace)) {
      return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
    }

    const [{ rowsUpdated }] = yield* db
      .$queryRaw(Prisma.sql`
        SELECT COALESCE(SUM(reference_occurrence_refresh_latest(circle."teamId", NULL)), 0)::int
          AS "rowsUpdated"
        FROM (
          SELECT DISTINCT share."teamId"
          FROM "ReferenceOccurrence" AS share
          WHERE share."organizationId" = ${workspace.value.id}
            AND share."teamId" IS NOT NULL
        ) AS circle
      `)
      .pipe(
        Effect.flatMap((rows) => Schema.decodeUnknown(RefreshedShares)(rows).pipe(Effect.orDie)),
      );

    if (rowsUpdated === 0) return { status: "skipped", reason: "already_complete" } as const;

    return { status: "succeeded", metrics: { rowsUpdated } } as const;
  },
);
