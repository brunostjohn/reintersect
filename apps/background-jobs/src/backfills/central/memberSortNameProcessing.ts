import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Effect, Option } from "effect";
import { workspaceFilter } from "./mediaDiscovery";

export const processWorkspaceSortNames = Effect.fn("backfills.memberSortName.process")(function* (
  request: ProcessBackfillOptions,
) {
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

  const rowsUpdated = yield* db.$executeRaw(Prisma.sql`
    UPDATE "member" AS person
    SET "sortName" = member_sort_name(account."name", account."firstName", account."lastName")
    FROM "user" AS account
    WHERE account."id" = person."userId"
      AND person."organizationId" = ${workspace.value.id}
      AND person."createdAt" <= ${request.cutoff}::timestamp(3)
      AND person."sortName" IS DISTINCT FROM
        member_sort_name(account."name", account."firstName", account."lastName")
  `);

  if (rowsUpdated === 0) return { status: "skipped", reason: "already_complete" } as const;

  return { status: "succeeded", metrics: { rowsUpdated } } as const;
});
