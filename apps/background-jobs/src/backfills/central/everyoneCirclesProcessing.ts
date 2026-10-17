import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { ensureTeamHeadMany } from "@reintersect/database/turnState";
import { Array, Effect, Option, Schema } from "effect";
import { GENERAL_CIRCLE_SLUG } from "./everyoneCirclesDiscovery";
import { workspaceFilter } from "./mediaDiscovery";

const EVERYONE_TRANSACTION_TIMEOUT_MS = 60_000;

interface WorkspaceOptions {
  readonly organizationId: string;
  readonly cutoff: Date;
}

const designateEveryoneCircle = Effect.fn("backfills.everyoneCircles.designate")(function* ({
  organizationId,
  cutoff,
}: WorkspaceOptions) {
  const db = yield* PrismaService;

  const designated = yield* db.team.count({
    where: { orgId: organizationId, joinPolicy: "everyone" },
  });

  if (designated > 0) return Option.some(0);

  const general = yield* db.team
    .findFirst({
      where: {
        orgId: organizationId,
        slug: GENERAL_CIRCLE_SLUG,
        visibility: "public",
        createdAt: { lte: cutoff },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Effect.transposeMapOption(general, ({ id }) =>
    db.team
      .update({ where: { id }, data: { joinPolicy: "everyone" }, select: { id: true } })
      .pipe(Effect.as(1)),
  );
});

const JoinedRows = Schema.Tuple(Schema.Struct({ joined: Schema.Number }));

const joinedCount = (rows: unknown) =>
  Schema.decodeUnknown(JoinedRows)(rows).pipe(
    Effect.map(([{ joined }]) => joined),
    Effect.orDie,
  );

const joinEveryone = Effect.fn("backfills.everyoneCircles.join")(function* ({
  organizationId,
  cutoff,
}: WorkspaceOptions) {
  const db = yield* PrismaService;

  const circles = yield* db.team.findMany({
    where: { orgId: organizationId, joinPolicy: "everyone", createdAt: { lte: cutoff } },
    select: { id: true },
  });

  yield* ensureTeamHeadMany(Array.map(circles, ({ id }) => id));

  const rejoined = yield* db
    .$queryRaw(Prisma.sql`
      WITH target AS (
        SELECT membership."id", membership."teamId", membership."disabled" AS "wasDisabled"
        FROM "TeamMember" AS membership
        JOIN "Team" AS circle ON circle."id" = membership."teamId"
        JOIN "member" AS person ON person."id" = membership."memberId"
        WHERE circle."orgId" = ${organizationId}
          AND circle."joinPolicy" = 'everyone'
          AND circle."createdAt" <= ${cutoff}::timestamp(3)
          AND person."deactivated" = false
          AND (membership."joinedAt" IS NULL OR membership."disabled" = true)
          AND membership."updatedAt" <= ${cutoff}::timestamp(3)
      ),
      rejoined AS (
        UPDATE "TeamMember" AS membership
        SET "joinedAt" = (now() AT TIME ZONE 'UTC'),
            "disabled" = false,
            "updatedAt" = (now() AT TIME ZONE 'UTC')
        FROM target
        WHERE membership."id" = target."id"
        RETURNING membership."id"
      ),
      caught_up AS (
        INSERT INTO "TeamMemberReadState" ("id", "chatReadEntryId", "lastSeenActivityId", "updatedAt")
        SELECT target."id", head."latestStreamEntryId", head."latestActivityId",
               (now() AT TIME ZONE 'UTC')
        FROM target
        JOIN "TeamHead" AS head ON head."id" = target."teamId"
        WHERE target."wasDisabled"
        ON CONFLICT ("id") DO UPDATE
        SET "chatReadEntryId" = EXCLUDED."chatReadEntryId",
            "lastSeenActivityId" = EXCLUDED."lastSeenActivityId",
            "updatedAt" = EXCLUDED."updatedAt"
      )
      SELECT count(*)::int AS "joined" FROM rejoined
    `)
    .pipe(Effect.flatMap(joinedCount));
  const added = yield* db
    .$queryRaw(Prisma.sql`
      WITH added AS (
        INSERT INTO "TeamMember" (
          "id", "teamId", "memberId", "role", "disabled", "notificationMode",
          "chatNotificationMode", "joinedAt", "createdAt", "updatedAt"
        )
        SELECT circle."id" || '_' || person."id", circle."id", person."id", 'member'::"TeamRole",
               false, 'all'::"TeamNotificationMode", 'conversations'::"ChatNotificationMode",
               (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
        FROM "Team" AS circle
        JOIN "member" AS person
          ON person."organizationId" = circle."orgId" AND person."deactivated" = false
        WHERE circle."orgId" = ${organizationId}
          AND circle."joinPolicy" = 'everyone'
          AND circle."createdAt" <= ${cutoff}::timestamp(3)
          AND person."createdAt" <= ${cutoff}::timestamp(3)
        ON CONFLICT ("teamId", "memberId") DO NOTHING
        RETURNING "id", "teamId"
      ),
      caught_up AS (
        INSERT INTO "TeamMemberReadState" ("id", "chatReadEntryId", "lastSeenActivityId", "updatedAt")
        SELECT added."id", head."latestStreamEntryId", head."latestActivityId",
               (now() AT TIME ZONE 'UTC')
        FROM added
        JOIN "TeamHead" AS head ON head."id" = added."teamId"
      )
      SELECT count(*)::int AS "joined" FROM added
    `)
    .pipe(Effect.flatMap(joinedCount));

  return { rejoined, added };
});

export const processEveryoneCircle = Effect.fn("backfills.everyoneCircles.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("organizationId", request.target.id);

  return yield* db.$transaction(
    Effect.gen(function* () {
      const workspace = yield* db.organization
        .findFirst({
          where: {
            createdAt: { lte: request.cutoff },
            AND: [{ id: request.target.id }, { id: workspaceFilter(request.scope) }],
          },
          select: { id: true },
        })
        .pipe(Effect.map(Option.fromNullable));

      if (Option.isNone(workspace))
        return { status: "skipped", reason: "missing_or_out_of_scope" } as const;

      const options = { organizationId: workspace.value.id, cutoff: request.cutoff };
      const designated = yield* designateEveryoneCircle(options);

      if (Option.isNone(designated))
        return { status: "skipped", reason: "no_public_general_circle" } as const;

      const { rejoined, added } = yield* joinEveryone(options);

      if (designated.value + rejoined + added === 0)
        return { status: "skipped", reason: "nothing_to_write" } as const;

      return {
        status: "succeeded",
        metrics: { circles: designated.value, rejoined, added },
      } as const;
    }),
    { timeout: EVERYONE_TRANSACTION_TIMEOUT_MS },
  );
});
